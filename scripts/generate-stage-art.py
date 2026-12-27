#!/usr/bin/env python3
"""
原画风 3D 纸艺精灵图集锻造脚本（PaperStage Level-1 Pop-Up Books）

职责：
1. 以 apps/web/public/books/<slug>/page-*.webp（严格禁用含中文大字的 cover.webp）作为风格参考图，
   调用 OpenAI 图像编辑接口（gpt-image-2.6-flare，background=transparent）为每本绘本生成无文字、
   原画风一致、透明底的独立角色与道具精灵；
2. 对每个精灵执行透明杂点清洗、模拟 dieCut.ts（185px, alpha>=106）单连通轮廓质检、紧凑裁切；
3. 自动以自适应行装箱算法将精灵打包为 1536x1024 RGBA WebP 图集写入
   apps/web/public/paper/books/<slug>/sheet-1.webp（按需拆 sheet-2.webp），确保单张 <= 550 KB；
4. 同步生成精确像素坐标表 apps/web/public/paper/books/<slug>/atlas.json，杜绝手工估算裁切错位。

环境变量：
- VID_IMAGE_API_KEY（或 OPENAI_API_KEY）：OpenAI API Bearer 密钥（脚本绝不打印密钥）。
"""

from __future__ import annotations

import argparse
import base64
import concurrent.futures
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

from PIL import Image

# 仓库根目录与关键目录路径
REPO_ROOT = Path(__file__).resolve().parent.parent
BOOKS_SRC_DIR = REPO_ROOT / "apps" / "web" / "public" / "books"
PAPER_OUT_DIR = REPO_ROOT / "apps" / "web" / "public" / "paper" / "books"

# 默认缓存目录放在工作区外的临时目录，避免污染 git 仓库
DEFAULT_CACHE_DIR = Path(
    os.environ.get(
        "PAPERSTAGE_ART_CACHE",
        "/home/antigravity/.gemini/jetski/brain/7d6bae14db40aed59dbf7a1c6aa366ce/scratch/stage-art-cache",
    )
)

# 图像模型与图集规格常量
DEFAULT_MODEL = "gpt-image-2.6-flare"
DEFAULT_QUALITY = "medium"
SHEET_WIDTH = 1536
SHEET_HEIGHT = 1024
GUTTER_PX = 20  # 精灵间最小透明间隙，确保 dieCut rim 膨胀绝不粘连串色
MAX_SHEET_BYTES = 540_000  # 单张 WebP 严格控制在 540 KB 以内（低于 550 KB 门禁）

# 通用零文字与模切纸艺约束后缀
COMMON_CONSTRAINTS = (
    "Single isolated storybook cutout illustration on a pure transparent background. "
    "Centered with generous transparent margin around all sides. "
    "Form one cohesive, single connected silhouette suitable for die-cut pop-up book cardstock "
    "(avoid detached floating speckles or disconnected fragments). "
    "Soft matte painted texture matching the reference pages, NO background scene, NO floor or ground shadow, "
    "NO frame, NO border, NO text, NO letters, NO numbers, NO Chinese characters, NO pinyin, NO watermark."
)


@dataclass(frozen=True)
class SpriteSpec:
    """单个透明精灵的生成规格"""

    key: str  # atlas 中的唯一键名
    prompt: str  # 角色/道具的详细视觉描述
    refs: Tuple[str, ...]  # 参考原画文件名（严禁包含 cover.webp！）
    weight: float = 1.0  # 装箱面积权重（主角或大景片可适当提高）


@dataclass(frozen=True)
class BookArtSpec:
    """单本绘本的画风基调与精灵表规格"""

    slug: str
    style_anchor: str
    sprites: Tuple[SpriteSpec, ...]


# =============================================================================
# 全部 10 本幼儿启蒙绘本的原画风锚点与 120 个独立精灵规格
# =============================================================================
BOOK_SPECS: Dict[str, BookArtSpec] = {
    "bear-borrows-the-moon": BookArtSpec(
        slug="bear-borrows-the-moon",
        style_anchor=(
            "Match the exact thick gouache, oil pastel and fine colored-pencil storybook illustration style of the "
            "reference pages. Palette: warm cinnamon brown (#95542F, #5E2F1F), cream (#EAC896), brick red (#BA362A), "
            "warm white (#E0C19E), luminous golden moonlight (#FBDE6E, #FBF19C), woodland moss (#616021), "
            "soft charcoal-brown accents (#1A180E). Lineless painterly brushwork with soft warm golden rim light. "
            "Do NOT transfer one character's clothing or scarf onto other characters or props."
        ),
        sprites=(
            SpriteSpec(
                "bear-peek",
                "Friendly round cinnamon-brown bear cub wearing his bright brick-red knitted scarf with tassels, "
                "leaning gently forward from the side and waving one paw warmly with kind dark eyes.",
                ("page-1.webp", "page-6.webp"),
                1.15,
            ),
            SpriteSpec(
                "bear-reach",
                "Full-body round cinnamon-brown bear cub wearing his bright brick-red knitted scarf with tassels, "
                "standing upright clearly on two hind legs (anthropomorphic toddler bear posture, only two legs and two arms), "
                "left paw resting gently against belly, looking upward happily and reaching his right paw high toward the sky.",
                ("page-2.webp", "page-5.webp"),
                1.15,
            ),
            SpriteSpec(
                "bear-scoop",
                "Round cinnamon-brown bear cub in bright brick-red knitted scarf with tassels, kneeling gently and "
                "leaning down with both paws holding an ivory ceramic bowl ready to scoop water.",
                ("page-3.webp", "page-5.webp"),
                1.15,
            ),
            SpriteSpec(
                "bear-tiptoe",
                "Full-body round cinnamon-brown bear cub wearing his bright brick-red knitted scarf with trailing tassels "
                "behind him, carefully tiptoeing sideways on two hind feet while carrying a wide ivory bowl with glowing golden water in front.",
                ("page-5.webp", "page-6.webp"),
                1.25,
            ),
            SpriteSpec(
                "bear-smile",
                "Round cinnamon-brown bear cub in bright brick-red knitted scarf sitting peacefully with gentle happy "
                "crescent-smiling eyes and paws resting warmly.",
                ("page-6.webp", "page-1.webp"),
                1.10,
            ),
            SpriteSpec(
                "bunny-awake",
                "Small soft warm-white bunny (#E0C19E) with long pink-lined ears and big wide curious dark eyes, "
                "sitting cozily with tiny front paws tucked. Plain fluffy white fur neck and body, strictly NO scarf, "
                "NO clothing, NO ribbon or collar.",
                ("page-1.webp", "page-6.webp"),
                1.00,
            ),
            SpriteSpec(
                "bunny-sleep",
                "Small soft warm-white bunny (#E0C19E) with long pink-lined ears peacefully asleep, eyes closed in gentle curved "
                "happy lines, snuggled comfortably. Plain white fur, NO scarf or clothing.",
                ("page-6.webp", "page-1.webp"),
                1.00,
            ),
            SpriteSpec(
                "quilt-patchwork",
                "Cozy folded children's patchwork quilt blanket with warm red, cream, mustard-yellow and soft blue "
                "floral fabric squares, puffed soft edges.",
                ("page-1.webp", "page-6.webp"),
                1.05,
            ),
            SpriteSpec(
                "moon-full",
                "Large round glowing golden full moon (#FBDE6E to #FBF19C) painted with rich circular gouache and "
                "pastel brush texture, warm soft lunar glow.",
                ("page-2.webp", "page-4.webp"),
                0.95,
            ),
            SpriteSpec(
                "bowl-moon",
                "Wide handmade ivory ceramic bowl seen slightly from above, filled with ink-blue pond water holding a "
                "shimmering golden full moon reflection inside.",
                ("page-4.webp", "page-6.webp"),
                1.05,
            ),
            SpriteSpec(
                "paws-bowl-closeup",
                "Close-up symmetrical top-down view of a wide ivory bowl held securely on the left and right sides by "
                "two fuzzy cinnamon-brown bear paws with brick-red knitted cuffs, shimmering blue water inside.",
                ("page-4.webp", "page-3.webp"),
                1.15,
            ),
            SpriteSpec(
                "moss-arch",
                "Lush curving woodland mossy tree-root arch cluster dotted with tiny cream bells and violet woodland "
                "flowers and soft olive-green moss tufts (#616021), curved as a storybook foreground frame piece.",
                ("page-1.webp", "page-6.webp"),
                1.10,
            ),
        ),
    ),
    "whale-takes-a-breath": BookArtSpec(
        slug="whale-takes-a-breath",
        style_anchor=(
            "Match the painterly oil-pastel and thick gouache marine storybook style of the reference pages. "
            "Palette: turquoise-teal (#1C7B94), cream (#D0C9AE, #EADCC3), bright coral-orange (#E3713B), "
            "deep Prussian ocean blue (#024572), sunlit sky blue (#60A7E5), sunlit foam gold (#FDDEBE). "
            "Lineless painterly edges, rich brushstroke texture, warm toddler-friendly storybook feel."
        ),
        sprites=(
            SpriteSpec(
                "whale-dive",
                "Friendly turquoise humpback whale calf (#1C7B94) with cream pleated belly (#D0C9AE), gentle subtle "
                "snout texture, and long graceful flippers diving headfirst diagonally downward, tail pointing upward, kind happy eyes.",
                ("page-1.webp", "page-2.webp"),
                1.20,
            ),
            SpriteSpec(
                "whale-swim",
                "Friendly turquoise humpback whale calf (#1C7B94) with cream pleated belly (#D0C9AE), long outstretched "
                "pectoral flippers and warm gentle smile swimming smoothly in side profile.",
                ("page-2.webp", "page-4.webp"),
                1.25,
            ),
            SpriteSpec(
                "whale-up",
                "Friendly turquoise humpback whale calf (#1C7B94) with cream pleated belly swimming energetically "
                "nose-up toward the bright ocean surface, flippers spread gracefully.",
                ("page-4.webp", "page-2.webp"),
                1.20,
            ),
            SpriteSpec(
                "whale-surface",
                "Upper half of the friendly turquoise humpback whale calf surfacing happily with smiling eyes, "
                "smooth rounded brow with blowholes on top of head and gentle foam along waterline base.",
                ("page-5.webp", "page-2.webp"),
                1.15,
            ),
            SpriteSpec(
                "whale-tail",
                "Broad graceful notched turquoise humpback whale tail fluke arching upward out of sparkling water, "
                "cream underside markings and bright sea-foam rim along base.",
                ("page-6.webp", "page-5.webp"),
                1.10,
            ),
            SpriteSpec(
                "fish-school",
                "Tight swirling cohesive cluster of five cute tiny coral-orange fish (#E3713B) swimming together "
                "with slightly overlapping translucent light-blue bubble streams connecting them into one cutout.",
                ("page-2.webp", "page-4.webp"),
                1.05,
            ),
            SpriteSpec(
                "fish-closeup",
                "Charming close-up side profile of a single plump coral-orange fish (#E3713B) with bright expressive eye, "
                "slightly open little mouth, and delicate translucent fins.",
                ("page-3.webp", "page-2.webp"),
                1.10,
            ),
            SpriteSpec(
                "fish-gill",
                "Curved painterly coral-orange fish gill cover flap with a soft rose-pink delicate feathered gill arch "
                "peeking underneath, clean organic cutout.",
                ("page-3.webp", "page-2.webp"),
                0.85,
            ),
            SpriteSpec(
                "spout-mist",
                "Soft fan-shaped plume of misty cream-white ocean spray and sparkling water mist rising upward like a "
                "gentle fountain, painted with cohesive airy gouache strokes.",
                ("page-5.webp", "page-6.webp"),
                1.00,
            ),
            SpriteSpec(
                "wave-crest",
                "Wide horizontal curling ocean wave strip in deep Prussian blue (#024572) and bright turquoise with "
                "warm cream foamy whitecaps and sunlit golden sparkles.",
                ("page-5.webp", "page-6.webp"),
                1.10,
            ),
            SpriteSpec(
                "coral-kelp",
                "Cluster of swaying deep-sea teal kelp fronds and soft coral-pink sea anemones rooted together on a "
                "small smooth seabed rock.",
                ("page-1.webp", "page-2.webp"),
                1.00,
            ),
            SpriteSpec(
                "sun-cloud",
                "Fluffy warm cream-white sea sky cloud (#EADCC3) tinted with soft sunlit peach along its lower edge, "
                "painterly oil pastel strokes.",
                ("page-5.webp", "page-6.webp"),
                0.90,
            ),
        ),
    ),
    "cloud-bakery": BookArtSpec(
        slug="cloud-bakery",
        style_anchor=(
            "Match the warm vintage European gouache and fine colored-pencil storybook style of the reference pages. "
            "Palette: rosy coral-pink (#F18A7B), cream white (#F8E9D3), butter yellow (#FBC74E), sky blue (#54A8F4), "
            "warm baked golden-brown (#F4B15C), dusty slate blue (#6992A3), azure blue (#429EF1), walnut brown (#4F372A). "
            "Warm sunlight, rich matte paper-like brushwork, no black ink outlines. "
            "Do NOT place chef hats or aprons on non-rabbit props or birds."
        ),
        sprites=(
            SpriteSpec(
                "bunny-wave",
                "Full-body rosy coral-pink rabbit baker (#F18A7B) with big bright eyes, whiskers and two cute tiny front teeth, "
                "wearing a tall pleated white chef hat, rolled white shirt sleeves and butter-yellow apron with big bow, "
                "standing upright on two feet and waving happily.",
                ("page-1.webp", "page-6.webp"),
                1.20,
            ),
            SpriteSpec(
                "bunny-knead",
                "Rosy coral-pink rabbit baker (#F18A7B) in tall pleated white chef hat, white sleeves and butter-yellow "
                "apron leaning happily forward with both rosy paws pressing down as if kneading soft dough.",
                ("page-2.webp", "page-1.webp"),
                1.15,
            ),
            SpriteSpec(
                "bunny-amazed",
                "Full-body rosy coral-pink rabbit baker (#F18A7B) in tall pleated white chef hat and butter-yellow apron "
                "standing on two feet, tilting her head upward in cheerful wonder with ears perked and paws lifted.",
                ("page-3.webp", "page-5.webp"),
                1.15,
            ),
            SpriteSpec(
                "bunny-mitts",
                "Full-body rosy coral-pink rabbit baker (#F18A7B) standing on two feet in tall pleated white chef hat "
                "and butter-yellow bow apron, wearing thick quilted slate-blue oven mitts on both raised empty paws, "
                "beaming with pride. Hands are EMPTY — strictly NO baking tray, NO bread buns, NO kitchen counter.",
                ("page-4.webp", "page-1.webp"),
                1.15,
            ),
            SpriteSpec(
                "cloud-dough",
                "Plump billowy puff of soft white cloud dough dusted with a hint of flour, cozy pillowy rounded shape.",
                ("page-2.webp", "page-3.webp"),
                0.95,
            ),
            SpriteSpec(
                "blue-bowl",
                "ISOLATED EMPTY BOWL ONLY: one large round ceramic mixing bowl in dusty cottage blue decorated with "
                "delicate hand-painted white leaf patterns around its exterior, seen from a slight front angle with an "
                "EMPTY hollow interior rim. Strictly NO dough, NO cloud, NO flour pile, NO spoon, NO bunny.",
                ("page-3.webp",),
                1.00,
            ),
            SpriteSpec(
                "dough-tower",
                "Enormous fluffy towering mound of risen white-cream cloud dough puffed high and billowing softly "
                "like three stacked soft clouds.",
                ("page-3.webp", "page-2.webp"),
                1.10,
            ),
            SpriteSpec(
                "oven-brick",
                "Charming storybook arched hilltop stone-and-brick bakery oven facade in warm cream terracotta (#D3A777) "
                "with warm glowing golden interior arch.",
                ("page-4.webp", "page-1.webp"),
                1.15,
            ),
            SpriteSpec(
                "cloud-bun",
                "Single puffy golden-brown baked cloud-shaped sweet bread bun (#F4B15C) with soft toasted top and "
                "light flour dusting, cute fluffy cloud silhouette.",
                ("page-4.webp", "page-5.webp"),
                0.90,
            ),
            SpriteSpec(
                "bun-tray",
                "Rustic wooden-handled metal baking tray piled neatly with four fluffy golden baked cloud-shaped buns.",
                ("page-4.webp", "page-5.webp"),
                1.05,
            ),
            SpriteSpec(
                "bluebird",
                "Tiny cheerful azure-blue songbird (#429EF1) with soft cream belly, spread little wings and happy open "
                "beak fluttering joyfully. Natural little bird only, NO hat or clothes.",
                ("page-6.webp", "page-5.webp"),
                0.90,
            ),
            SpriteSpec(
                "bakery-flowers",
                "Cozy terracotta windowsill flower box overflowing with tiny cream daisies, golden blossoms and "
                "soft sage green leaves.",
                ("page-1.webp", "page-6.webp"),
                1.00,
            ),
        ),
    ),
    "hedgehog-peeks-out": BookArtSpec(
        slug="hedgehog-peeks-out",
        style_anchor=(
            "Match the tender fairy-tale thick gouache and fine colored-pencil rainy garden style of the reference pages. "
            "Palette: cinnamon brown (#804C2B), warm cream (#ECBA8B), sunny yellow (#F5B21A), broad emerald green (#638542, #22574B), "
            "warm wet porch wood (#714126), soft pink hydrangea (#DB899A), stormy slate blue (#32405A), silver rain highlights. "
            "Soft painterly brushwork with clean cohesive outer contours suitable for cardstock die-cutting."
        ),
        sprites=(
            SpriteSpec(
                "hedgehog-scared",
                "Tiny round cinnamon hedgehog (#804C2B softly grouped prickles with light tips, cream fuzzy face #ECBA8B, "
                "round black nose, rosy cheeks) hunching shyly with paws tucked close, looking up cautiously.",
                ("page-1.webp", "page-2.webp"),
                1.05,
            ),
            SpriteSpec(
                "hedgehog-ball",
                "Tiny cinnamon hedgehog curled completely into a cozy round prickly ball with softly grouped cinnamon "
                "spines and just a tiny black nose tip peeking in the center.",
                ("page-2.webp", "page-3.webp"),
                1.05,
            ),
            SpriteSpec(
                "hedgehog-peek",
                "Tiny cinnamon hedgehog slowly uncurling from its round posture, gently lifting its cream muzzle and "
                "cute black nose upward with bright curious eyes.",
                ("page-5.webp", "page-4.webp"),
                1.10,
            ),
            SpriteSpec(
                "hedgehog-giggle",
                "Tiny cinnamon hedgehog standing happily with joyful squinting smiling eyes, rosy cheeks and little "
                "upturned black nose giggling sweetly.",
                ("page-6.webp", "page-5.webp"),
                1.10,
            ),
            SpriteSpec(
                "snail-shy",
                "Little garden snail with bright sunny yellow spiral shell (#F5B21A), tucked shyly inside its shell "
                "opening with just two cute round eyes peeking out.",
                ("page-3.webp", "page-2.webp"),
                0.95,
            ),
            SpriteSpec(
                "snail-happy",
                "Little garden snail with bright sunny yellow spiral shell (#F5B21A) and soft cream body extending "
                "cheerful eye stalks and a gentle smile.",
                ("page-6.webp", "page-1.webp"),
                1.00,
            ),
            SpriteSpec(
                "big-leaf",
                "Broad curving emerald-green garden hosta leaf (#638542) arching gracefully like a natural rain "
                "umbrella with crisp painterly veins and glossy rain sheen.",
                ("page-1.webp", "page-4.webp"),
                1.25,
            ),
            SpriteSpec(
                "raindrop-big",
                "Single plump glistening silver-blue teardrop raindrop with luminous white highlights and gentle "
                "translucent sheen.",
                ("page-4.webp", "page-6.webp"),
                0.85,
            ),
            SpriteSpec(
                "thundercloud",
                "Plump rolling dark slate-blue rain cloud (#32405A) with soft painterly edges and a small warm pale "
                "golden lightning zigzag attached directly to its lower edge.",
                ("page-1.webp", "page-4.webp"),
                1.05,
            ),
            SpriteSpec(
                "hydrangea-pot",
                "Weathered terracotta garden pot brimming with lush soft pink hydrangea clusters (#DB899A) and "
                "deep green foliage.",
                ("page-1.webp", "page-6.webp"),
                1.10,
            ),
            SpriteSpec(
                "watering-can",
                "Vintage matte silver-grey galvanized tin garden watering can with curved spout and handle, "
                "soft painterly highlights.",
                ("page-4.webp", "page-6.webp"),
                1.00,
            ),
            SpriteSpec(
                "coneflowers",
                "Small garden clump of rosy-purple coneflowers with warm golden centers and slender green stems.",
                ("page-6.webp", "page-4.webp"),
                1.00,
            ),
        ),
    ),
    "spoon-in-the-bath": BookArtSpec(
        slug="spoon-in-the-bath",
        style_anchor=(
            "Match the cozy mint-green kitchen palette and warm children's picture-book colored-pencil & soft gouache "
            "style of the reference pages, harmonized for charming handcrafted paper cutout aesthetics. "
            "Palette: sage mint green (#88A17B), warm cream (#F9E8CB), bright orange (#F2741C), golden pumpkin orange (#EA9407), "
            "sunny yellow (#F6B930), cottage blue (#536F96), pearlescent soap white (#F4EAE5). "
            "Do NOT put cartoon faces on bowls, food, strawberries, sponges or faucets."
        ),
        sprites=(
            SpriteSpec(
                "spoon-happy",
                "Clean shiny silver children's spoon standing upright with its cute simple smiling face painted "
                "ONLY on the rounded bright orange handle (#F2741C); the silver spoon bowl is completely smooth, clean and blank.",
                ("page-1.webp", "page-2.webp"),
                1.05,
            ),
            SpriteSpec(
                "spoon-messy",
                "Playful silver children's spoon with cheerful smiling face ONLY on its bright orange handle (#F2741C), "
                "and funny splashes of golden pumpkin soup and creamy white yogurt dotted across the silver bowl.",
                ("page-4.webp", "page-2.webp"),
                1.05,
            ),
            SpriteSpec(
                "spoon-mirror",
                "Large upright close-up of the polished curved silver spoon with smiling bright orange handle (#F2741C), "
                "the shiny silver bowl clearly reflecting the delighted laughing face of a black-haired bowl-cut toddler.",
                ("page-6.webp", "page-1.webp"),
                1.20,
            ),
            SpriteSpec(
                "toddler-wave",
                "Adorable toddler with neat black bowl-cut hair, rosy cheeks, blue-and-white striped shirt and sunny "
                "yellow bear-face bib (#F6B930), happily raising one open five-fingered hand to wave hello.",
                ("page-1.webp", "page-6.webp"),
                1.20,
            ),
            SpriteSpec(
                "toddler-yum",
                "Adorable black bowl-cut toddler in blue-and-white striped shirt and sunny yellow bear-face bib (#F6B930), "
                "smiling with happy closed eyes and rosy cheeks, ready for a yummy bite.",
                ("page-1.webp", "page-6.webp"),
                1.15,
            ),
            SpriteSpec(
                "pumpkin-bowl",
                "Cozy cottage-blue patterned ceramic bowl (#536F96) brimming with thick velvety golden-orange "
                "pumpkin soup (#EA9407) with subtle cream swirl. Plain bowl, NO face.",
                ("page-2.webp", "page-1.webp"),
                1.10,
            ),
            SpriteSpec(
                "soup-scoop",
                "Generous glossy golden dollop of thick pumpkin soup (#EA9407) with a cute rounded drip at bottom, "
                "painted in warm appetizing gouache. NO spoon, NO face.",
                ("page-2.webp", "page-3.webp"),
                0.85,
            ),
            SpriteSpec(
                "yogurt-cup",
                "Cute small cream-white ceramic cup decorated with red strawberry motifs, filled with fluffy "
                "creamy white yogurt and tiny diced red strawberry bits on top. Plain cup, NO face.",
                ("page-3.webp", "page-2.webp"),
                1.05,
            ),
            SpriteSpec(
                "strawberry",
                "Plump ripe ruby-red garden strawberry with tiny golden seeds and fresh leafy green calyx cap. Realistic cute fruit, NO face.",
                ("page-3.webp", "page-1.webp"),
                0.90,
            ),
            SpriteSpec(
                "bubble-mound",
                "Fluffy cloud-like mound of pearlescent white soap suds (#F4EAE5) with gentle pastel rainbow sheen "
                "shaped like a cozy bubble bath pile or bubble hat.",
                ("page-4.webp", "page-5.webp"),
                1.10,
            ),
            SpriteSpec(
                "yellow-sponge",
                "Soft rounded rectangular bright yellow kitchen bath sponge with cute painterly pores and light "
                "soapy foam edge. Plain sponge, NO face.",
                ("page-5.webp", "page-4.webp"),
                0.95,
            ),
            SpriteSpec(
                "kitchen-faucet",
                "Curved vintage brushed-silver kitchen sink gooseneck faucet with a smooth shimmering ribbon of clear "
                "blue-white water flowing directly from the spout.",
                ("page-5.webp", "page-4.webp"),
                1.10,
            ),
        ),
    ),
    "leaf-boat-ahoy": BookArtSpec(
        slug="leaf-boat-ahoy",
        style_anchor=(
            "Match the enchanting macro-photography storybook style and thick impasto acrylic/oil botanical pond "
            "brushwork of the reference pages. Palette: charcoal-brown (#322A23), cherry red (#B82B25), "
            "vibrant lime leaf green (#748B11, #90BA38), jade pond green (#33614F, #537F71), lush pink lotus (#EE8494, #F68BAD), "
            "golden seed pod (#F0B437), warm twig brown (#906E43). Lineless with warm sunlight rim light. "
            "Do NOT place red caps or ant parts on plants, stones, twigs or lotus props."
        ),
        sprites=(
            SpriteSpec(
                "ant-hop",
                "Tiny fuzzy charcoal-black ant (#322A23) with big bright eyes, antennae and joyful smile, wearing a "
                "cherry-red knitted brimmed cap (#B82B25), captured mid-hop with cute six legs tucked playfully.",
                ("page-1.webp", "page-5.webp"),
                1.05,
            ),
            SpriteSpec(
                "ant-sail",
                "Tiny fuzzy charcoal-black ant wearing its cherry-red knitted brimmed cap (#B82B25), standing proudly "
                "upright with one little hand pointing excitedly ahead and bright smiling eyes.",
                ("page-2.webp", "page-5.webp"),
                1.05,
            ),
            SpriteSpec(
                "ant-lift",
                "Tiny fuzzy charcoal-black ant wearing its cherry-red knitted brimmed cap (#B82B25), raising both "
                "front arms joyfully overhead with a huge delighted grin.",
                ("page-4.webp", "page-5.webp"),
                1.05,
            ),
            SpriteSpec(
                "ant-paddle",
                "ISOLATED CHARACTER ONLY: tiny fuzzy charcoal-black ant wearing its cherry-red knitted brimmed cap (#B82B25), "
                "laughing with happy crescent eyes while standing and gripping a short brown wooden twig diagonally like "
                "a paddle. Strictly NO green leaf boat, NO pond water, NO lotus, NO background.",
                ("page-5.webp", "page-4.webp"),
                1.15,
            ),
            SpriteSpec(
                "ant-cheer",
                "Tiny fuzzy charcoal-black ant wearing its cherry-red knitted brimmed cap (#B82B25), looking straight "
                "upward in joyful awe with arms thrown wide in celebration.",
                ("page-6.webp", "page-5.webp"),
                1.05,
            ),
            SpriteSpec(
                "leaf-boat",
                "Empty curved canoe-shaped vibrant lime-green fallen leaf boat (#748B11 to #90BA38) with upturned prow "
                "tip and rich impasto painted leaf veins. Empty boat only, NO ant inside.",
                ("page-1.webp", "page-5.webp"),
                1.25,
            ),
            SpriteSpec(
                "moss-pebble",
                "Smooth rounded pondside river pebble topped with velvety emerald-green moss tuft.",
                ("page-1.webp", "page-3.webp"),
                0.95,
            ),
            SpriteSpec(
                "twig-paddle",
                "Short sturdy rustic brown wooden twig (#906E43) with glossy pond water sheen, shaped cleanly like a "
                "miniature boat paddle.",
                ("page-4.webp", "page-3.webp"),
                0.95,
            ),
            SpriteSpec(
                "lotus-bud",
                "Tall graceful green stem topped with a tightly closed plump pink lotus flower bud (#EE8494) "
                "painted with rich impasto petal strokes.",
                ("page-2.webp", "page-6.webp"),
                1.10,
            ),
            SpriteSpec(
                "lotus-petal",
                "ISOLATED BOTANICAL PART ONLY: a lush fan of three overlapping cupped painterly rosy-pink lotus flower "
                "petals (#EE8494, #F68BAD) with soft translucent sunlit tips and rich impasto brush texture. "
                "Strictly NO green stem, NO yellow seed pod, NO lily pad, NO water — ONLY the three pink petals.",
                ("page-6.webp",),
                1.15,
            ),
            SpriteSpec(
                "lotus-pod",
                "ISOLATED MACRO CLOSE-UP OF LOTUS CENTER ONLY: one golden-yellow conical lotus seed pod (#F0B437) "
                "with cute round seed dimples on its flat top, surrounded by a short tufted collar of golden yellow "
                "stamens filling the frame. Strictly NO pink petals, NO full lotus blossom, NO green stem, NO leaves, NO water.",
                ("page-6.webp",),
                1.00,
            ),
            SpriteSpec(
                "lily-pad",
                "Broad round jade-green floating lotus lily pad (#537F71, #748B11) with a classic side notch and "
                "two glistening round water droplets resting on top.",
                ("page-1.webp", "page-6.webp"),
                1.10,
            ),
        ),
    ),
    "rabbit-on-the-wall": BookArtSpec(
        slug="rabbit-on-the-wall",
        style_anchor=(
            "Match the cozy oil-pastel and fine textured chalk-pastel bedtime storybook style of the reference pages. "
            "Palette: warm amber glow (#FAC776, #F2C266), terracotta orange (#C77634), sunny mustard yellow (#D99E2B), "
            "deep teal (#2C6067), moonlight slate blue (#4F6B94), dark walnut (#743E1F), dark red (#AA532D), "
            "soft dark shadow brown (#6B513D). Warm textured painterly finish."
        ),
        sprites=(
            SpriteSpec(
                "girl-back",
                "Three-quarter rear-side view of a cute 3-year-old Chinese girl with shiny black hair in two low pigtails "
                "tied with dark red hair ties (#AA532D), wearing sunny yellow pajamas patterned with tiny white bunnies, "
                "raising one little hand playfully.",
                ("page-2.webp", "page-4.webp"),
                1.15,
            ),
            SpriteSpec(
                "girl-front",
                "Sweet 3-year-old Chinese girl with shiny black hair in two low pigtails and dark red hair ties (#AA532D), "
                "wearing sunny yellow white-bunny-print pajamas, peachy cheeks, turning with bright curious eyes and gentle smile.",
                ("page-1.webp", "page-5.webp"),
                1.15,
            ),
            SpriteSpec(
                "girl-sleepy",
                "Sleepy 3-year-old Chinese girl with black low pigtails and dark red hair ties (#AA532D) in sunny yellow "
                "white-bunny-print pajamas, eyes closed peacefully with a sweet bedtime smile, head resting comfortably.",
                ("page-6.webp", "page-4.webp"),
                1.15,
            ),
            SpriteSpec(
                "hand-rabbit",
                "Close-up of a cute toddler hand in warm amber light with two fingers held up straight like tall "
                "rabbit ears and thumb curled to form a playful hand-shadow gesture, sunny yellow pajama cuff at wrist.",
                ("page-3.webp", "page-4.webp"),
                1.00,
            ),
            SpriteSpec(
                "shadow-rabbit",
                "Simple soft-edged flat dark brownish-grey silhouette (#6B513D) of a sitting long-eared rabbit hand "
                "shadow puppet — strictly a pure feathered dark shadow shape with NO eyes, NO fur, NO real animal features.",
                ("page-2.webp", "page-4.webp"),
                1.15,
            ),
            SpriteSpec(
                "lamp-off",
                "Charming small vintage bedside table lamp with an orange scalloped floral fabric shade unlit in cool "
                "evening shadow, wooden base and tiny beaded pull chain hanging down beside stem.",
                ("page-5.webp", "page-1.webp"),
                1.00,
            ),
            SpriteSpec(
                "lamp-on",
                "Charming small vintage bedside table lamp with its orange floral fabric shade glowing brightly with "
                "warm amber golden light (#F2C266, #FAC776), wooden base and tiny beaded pull chain.",
                ("page-1.webp", "page-2.webp"),
                1.05,
            ),
            SpriteSpec(
                "nightstand",
                "Cozy small dark walnut wooden bedside table (#743E1F) with a tiny round drawer knob painted in rich "
                "oil-pastel strokes.",
                ("page-1.webp", "page-5.webp"),
                1.00,
            ),
            SpriteSpec(
                "star-quilt",
                "Plush folded deep teal bedtime quilt (#2C6067, #356568) patterned with soft pale golden stars and "
                "tiny leaves, gentle cozy fabric folds.",
                ("page-5.webp", "page-6.webp"),
                1.15,
            ),
            SpriteSpec(
                "moon-window",
                "Cozy dark wooden bedroom window frame showing deep blue night sky (#3F618F) and a bright round pale "
                "silver-cream full moon glowing outside.",
                ("page-5.webp", "page-6.webp"),
                1.10,
            ),
            SpriteSpec(
                "pillow-plush",
                "Soft plump cream-white bedroom pillow with warm pastel fabric texture and gentle dimple.",
                ("page-6.webp", "page-5.webp"),
                0.95,
            ),
            SpriteSpec(
                "plush-stars",
                "Small cohesive cluster of three soft glowing warm-cream painted bedtime stars nested inside a subtle "
                "pastel crescent cloud wisp.",
                ("page-5.webp", "page-6.webp"),
                0.85,
            ),
        ),
    ),
    "elephant-boots": BookArtSpec(
        slug="elephant-boots",
        style_anchor=(
            "Match the delicate colored-pencil and transparent watercolor/gouache rainy-day storybook style of the "
            "reference pages. Palette: powder sky-blue (#85A1C8, #A5B5CA), soft peach pink (#E68DAD, #EFA2C5), "
            "vibrant lemon yellow (#FBCD0B, #EDBA18), fresh frog green (#768A56, #92B233), brick red (#8D483A), "
            "warm amber (#E8AF45), violet (#8C5CC2), soft grey-brown pencil shading (#463D34). "
            "Gentle furry colored-pencil strokes and crisp white watercolor splash highlights."
        ),
        sprites=(
            SpriteSpec(
                "elephant-sit",
                "Adorable plump fuzzy sky-blue toddler elephant (#85A1C8) sitting upright with big pink-lined ears, "
                "tiny head hair tuft, a CLEAR LONG CURVING elephant trunk reaching gracefully past its chin (like in page-5/page-6, NOT a stubby button nose), "
                "rosy cheeks and happy smile, wearing bright lemon-yellow rain boots.",
                ("page-5.webp", "page-6.webp"),
                1.20,
            ),
            SpriteSpec(
                "elephant-puzzled",
                "Plump fuzzy sky-blue toddler elephant (#85A1C8) with cute curving little trunk sitting with a puzzled "
                "tilted head, wearing one yellow rain boot on its right foot while lifting its bare pink-soled left foot curiously.",
                ("page-3.webp", "page-5.webp"),
                1.20,
            ),
            SpriteSpec(
                "elephant-listen",
                "Plump fuzzy sky-blue toddler elephant (#85A1C8) with cute curving little trunk standing on two feet, "
                "big pink-lined ears perked wide, holding both paws up curiously near one big ear in a listening pose.",
                ("page-4.webp", "page-5.webp"),
                1.15,
            ),
            SpriteSpec(
                "elephant-jump",
                "Joyful plump fuzzy sky-blue toddler elephant (#85A1C8) wearing both bright lemon-yellow rain boots, "
                "leaping happily mid-air with squinting laughing eyes, flapping ears and a LONG clearly visible curving "
                "elephant trunk raised proudly upward in an S-curve.",
                ("page-5.webp", "page-6.webp"),
                1.25,
            ),
            SpriteSpec(
                "boot-yellow",
                "Single bright glossy lemon-yellow children's rubber rain boot (#FBCD0B) standing upright with cute "
                "white raindrop highlights and soft watercolor shading. Empty boot only.",
                ("page-1.webp", "page-4.webp"),
                0.95,
            ),
            SpriteSpec(
                "boot-tilted",
                "Single bright lemon-yellow children's rubber rain boot (#FBCD0B) tilted playfully on an angle "
                "showing its open round top cuff and grooved sole. Empty boot only.",
                ("page-2.webp", "page-5.webp"),
                0.95,
            ),
            SpriteSpec(
                "frog-peek",
                "Tiny cheerful bright green tree frog (#92B233) sitting compactly with huge shiny round eyes and a "
                "wide cheeky smile.",
                ("page-5.webp", "page-6.webp"),
                0.90,
            ),
            SpriteSpec(
                "frog-leap",
                "Joyful bright green frog (#92B233) springing mid-air with long green hind legs stretched out and "
                "front toes spread wide in a big happy leap.",
                ("page-5.webp", "page-6.webp"),
                1.00,
            ),
            SpriteSpec(
                "red-door",
                "ONLY an EMPTY closed brick-red cottage wooden front door (#8D483A) with a small upper paned window "
                "glowing warmly with amber indoor light (#E8AF45) and wooden doorframe. Use reference ONLY for watercolor/pencil "
                "brush style — strictly NO elephant, NO animals, NO boots, NO flower pots, NO steps, NO background wall.",
                ("page-1.webp",),
                1.15,
            ),
            SpriteSpec(
                "hydrangea-bush",
                "Charming doorstep terracotta pot blooming with soft pink hydrangea clusters (#EFA2C5) and damp green leaves.",
                ("page-1.webp", "page-5.webp"),
                1.00,
            ),
            SpriteSpec(
                "purple-pot",
                "Small rustic clay doorstep flower pot with lush violet-purple blossoms (#8C5CC2) and emerald foliage.",
                ("page-1.webp", "page-6.webp"),
                0.95,
            ),
            SpriteSpec(
                "puddle-splash",
                "Lively crown-shaped splash of crisp white-and-sky-blue puddle water (#DEECEB, #AED2E5) springing up "
                "from concentric watery ripples, watercolor splashes cleanly connected into one cutout.",
                ("page-1.webp", "page-6.webp"),
                1.05,
            ),
        ),
    ),
    "grumpy-little-train": BookArtSpec(
        slug="grumpy-little-train",
        style_anchor=(
            "Match the rich vintage European impasto oil/acrylic storybook style of the reference pages. "
            "Palette: vintage peacock teal (#137272, #3D6F65), warm cream (#E4AD84), brass yellow (#D69E30, #F29D07), "
            "brick red (#CC4A3F, #EF6951), thick cream-white (#F6E7DA), olive meadow green (#67874A, #8A9C64), "
            "pink daisy (#E372B0), charcoal iron (#213738). Bold sculptural oil brushstrokes, warm sunny daylight. "
            "Do NOT put train faces or wheels onto signals, flowers, bells or butterflies."
        ),
        sprites=(
            SpriteSpec(
                "train-stop",
                "Expressive vintage peacock-teal steam locomotive (#137272) with brass top bell, black chimney, twin "
                "yellow headlamps, three linked yellow-rimmed wheels, brick-red cowcatcher and round cream face looking "
                "eagerly forward with slightly impatient eyebrows.",
                ("page-1.webp", "page-2.webp"),
                1.25,
            ),
            SpriteSpec(
                "train-angry",
                "Front three-quarter close-up of the peacock-teal steam locomotive with scrunched dark eyebrows, "
                "puffed rosy pink cheeks, downturned grumpy mouth, brass bell and black chimney.",
                ("page-3.webp", "page-1.webp"),
                1.20,
            ),
            SpriteSpec(
                "train-inhale",
                "Front three-quarter close-up of the peacock-teal steam locomotive with both eyes gently closed, "
                "soft rosy cheeks puffing peacefully and little mouth shaped like a round O taking a slow deep breath in.",
                ("page-4.webp", "page-3.webp"),
                1.20,
            ),
            SpriteSpec(
                "train-calm",
                "Vintage peacock-teal steam locomotive (#137272) with brass bell, linked yellow-rimmed wheels and "
                "brick-red cowcatcher, smiling serenely and patiently with relaxed happy eyes.",
                ("page-6.webp", "page-5.webp"),
                1.25,
            ),
            SpriteSpec(
                "signal-red",
                "Tall classic railway signal post with red-and-white striped pole, metal hood and a bright glowing "
                "circular red signal lamp (#EF6951).",
                ("page-1.webp", "page-6.webp"),
                1.05,
            ),
            SpriteSpec(
                "steam-puff",
                "Thick sculptural impasto cream-white puff of locomotive steam cloud (#F6E7DA) with swirling "
                "painterly edges.",
                ("page-3.webp", "page-1.webp"),
                0.95,
            ),
            SpriteSpec(
                "steam-ribbon",
                "Long graceful curving ribbon of billowing thick impasto cream-white steam (#F6E7DA) unfurling "
                "smoothly upward and sideways into the sky.",
                ("page-5.webp", "page-1.webp"),
                1.15,
            ),
            SpriteSpec(
                "butterfly-monarch",
                "Vibrant painted orange-and-black monarch butterfly (#F29D07) with delicate white wing spots, "
                "wings spread wide in rich oil-paint strokes.",
                ("page-6.webp", "page-5.webp"),
                0.90,
            ),
            SpriteSpec(
                "pink-daisy",
                "Cheerful cluster of blooming pink meadow daisies (#E372B0) with bright golden centers on leafy green stems.",
                ("page-6.webp", "page-1.webp"),
                0.95,
            ),
            SpriteSpec(
                "stone-viaduct",
                "Distant scenic European multi-arch warm stone railway viaduct bridge nestled on a rolling olive-green "
                "hillside with tiny red-roofed village cottages.",
                ("page-1.webp", "page-5.webp"),
                1.10,
            ),
            SpriteSpec(
                "brass-bell",
                "Polished vintage golden-brass steam locomotive bell (#D69E30) mounted on a tiny curved bracket, "
                "thick impasto shine.",
                ("page-3.webp", "page-6.webp"),
                0.85,
            ),
            SpriteSpec(
                "wildflowers",
                "Lively meadow tuft of olive grass blades dotted with tiny violet and cream wildflowers.",
                ("page-1.webp", "page-2.webp"),
                0.95,
            ),
        ),
    ),
    "seed-stretches": BookArtSpec(
        slug="seed-stretches",
        style_anchor=(
            "Match the naturalistic impasto oil-and-clay textured botanical brushwork of the reference pages ONLY for "
            "art medium and palette — do NOT copy the full soil cutaway composition. "
            "STRICT NON-ANTHROPOMORPHIC RULE: plants, seeds, roots, shoots, clouds and sun are REALISTIC botanical "
            "and nature forms with strictly NO eyes, NO faces, NO mouths. "
            "Palette: terracotta soil brown (#774121, #4E2B17), striped seed (#977B6B, #CBA892, #2F1811), "
            "ivory root (#EAE9E6), tender sprout green (#A2B355, #84A153), golden sunflower (#F2B705), "
            "crimson ladybug (#C8281D), warm brown snail (#967050), pale purple wildflower (#B183C5)."
        ),
        sprites=(
            SpriteSpec(
                "seed-whole",
                "Plump realistic black-and-cream striped sunflower seed resting gently on its side, textured matte "
                "naturalistic oil paint; strictly NO face or eyes.",
                ("page-1.webp", "page-2.webp"),
                1.00,
            ),
            SpriteSpec(
                "seed-split",
                "Close-up realistic damp striped sunflower seed shell cracking cleanly open at its narrow pointed tip "
                "with a tiny tender pale-yellow-cream sprout tip peeking out; strictly NO face or eyes.",
                ("page-3.webp", "page-4.webp"),
                1.10,
            ),
            SpriteSpec(
                "seed-rooted",
                "Partially opened striped sunflower seed coat resting horizontally in soil, ready to connect with "
                "a downward root below and upward shoot above; strictly NO face.",
                ("page-4.webp", "page-5.webp"),
                1.00,
            ),
            SpriteSpec(
                "root-segment",
                "ISOLATED botanical part ONLY: a single curling ivory-white downward taproot (#EAE9E6) branching into "
                "2-3 fine delicate white rootlets pointing downward. Strictly NO seed shell, NO green stem or shoot, "
                "NO soil, NO pebbles, NO ground, NO face — ONLY the bare ivory-white root floating on pure transparent background.",
                ("page-4.webp",),
                1.10,
            ),
            SpriteSpec(
                "shoot-hook",
                "ISOLATED botanical part ONLY: a single tender pale-green hooked young plant stem shoot (#A2B355) "
                "curved smoothly like an upside-down J arch at the top, fresh soft fuzz. Strictly NO seed coat, "
                "NO white roots, NO soil block, NO dirt cutaway, NO face — ONLY the green curved shoot floating on pure transparent background.",
                ("page-5.webp",),
                1.05,
            ),
            SpriteSpec(
                "seedling-leaves",
                "Fresh vibrant green sunflower seedling (#84A153, #A2B355) standing straight and unfurling its first "
                "symmetrical pair of plump fuzzy oval cotyledon leaves bathed in golden sunlight.",
                ("page-6.webp", "page-5.webp"),
                1.20,
            ),
            SpriteSpec(
                "ladybug",
                "LARGE MACRO CLOSE-UP of ONE single cute realistic crimson seven-spot ladybug (#C8281D) with glossy "
                "black-spotted shell perched on ONE tiny smooth grey pebble filling the whole frame. Strictly NO soil "
                "cutaway, NO ground landscape, NO seeds, NO sunflowers, NO snails, NO other plants.",
                ("page-6.webp",),
                0.95,
            ),
            SpriteSpec(
                "snail-brown",
                "Cute realistic warm-brown garden snail (#967050) with swirled earthy shell and extended graceful "
                "feelers crawling gently.",
                ("page-2.webp", "page-6.webp"),
                1.00,
            ),
            SpriteSpec(
                "sunflower-tall",
                "Bright sunny yellow blooming sunflower (#F2B705) with rich dark-brown seed center and broad fuzzy "
                "green leaves on a sturdy stem.",
                ("page-1.webp", "page-6.webp"),
                1.15,
            ),
            SpriteSpec(
                "rain-cloud",
                "ISOLATED SKY ELEMENT ONLY: one plump painterly spring blue-grey rain cloud (#7D9CB5, #B5D6F2) with "
                "soft translucent diagonal silvery rain streaks hanging directly below the cloud. Strictly NO ground, "
                "NO soil cutaway, NO underground scene, NO plants, NO seeds, NO snails, NO horizon, NO face.",
                ("page-2.webp",),
                1.05,
            ),
            SpriteSpec(
                "purple-wildflower",
                "Delicate clump of pale lavender-purple garden wildflowers (#B183C5) and lush green ground leaves.",
                ("page-1.webp", "page-6.webp"),
                0.95,
            ),
            SpriteSpec(
                "golden-sun",
                "ISOLATED SKY ELEMENT ONLY: one large round radiant golden spring sun orb (#DBBD60, #F2B705) surrounded "
                "by short painterly golden sunburst rays centered in the frame. Strictly NO face, NO eyes, NO ground, "
                "NO soil cutaway, NO landscape, NO flowers, NO seedlings, NO snails.",
                ("page-6.webp",),
                0.95,
            ),
        ),
    ),
}


def get_api_key() -> str:
    """安全获取 OpenAI API 密钥，严禁在日志中打印"""
    key = os.environ.get("VID_IMAGE_API_KEY") or os.environ.get("OPENAI_API_KEY")
    if not key:
        raise RuntimeError("未检测到环境变量 VID_IMAGE_API_KEY 或 OPENAI_API_KEY")
    return key


def call_image_edit(
    api_key: str,
    model: str,
    quality: str,
    prompt: str,
    ref_paths: Sequence[Path],
    retries: int = 3,
) -> bytes:
    """调用 OpenAI /v1/images/edits 生成透明底 PNG 字节流"""
    for p in ref_paths:
        if p.name == "cover.webp":
            raise ValueError(f"严禁将含中文大字的封面图传入参考图: {p}")
        if not p.exists():
            raise FileNotFoundError(f"参考图不存在: {p}")

    boundary = "----PaperStageArt" + uuid.uuid4().hex
    parts: List[bytes] = []

    def add_field(name: str, value: str) -> None:
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode("utf-8")
        )

    def add_file(name: str, filename: str, data: bytes, ctype: str) -> None:
        parts.append(
            (
                f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; '
                f'filename="{filename}"\r\nContent-Type: {ctype}\r\n\r\n'
            ).encode("utf-8")
            + data
            + b"\r\n"
        )

    add_field("model", model)
    add_field("prompt", prompt)
    add_field("size", "1024x1024")
    add_field("quality", quality)
    add_field("background", "transparent")
    add_field("output_format", "png")

    for rp in ref_paths:
        add_file("image[]", rp.name, rp.read_bytes(), "image/webp")

    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    last_err: Optional[Exception] = None
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(
            "https://api.openai.com/v1/images/edits",
            data=body,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": f"multipart/form-data; boundary={boundary}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=150) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            b64 = payload["data"][0]["b64_json"]
            return base64.b64decode(b64)
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")[:300]
            last_err = RuntimeError(f"HTTP {exc.code}: {err_body}")
            if exc.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(2.0 * attempt)
                continue
            raise last_err from exc
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(2.0 * attempt)
                continue
            raise
    raise RuntimeError(f"图像生成重试失败: {last_err}")


def analyze_diecut_connectivity(im: Image.Image, rim: int = 2) -> Tuple[float, int]:
    """
    模拟 apps/web/src/engine/paper/dieCut.ts 的降采样（≤185px）+ rim 膨胀 + alpha>=106 连通域检测。
    返回：(最大连通域面积占比, 连通域数量)
    """
    w, h = im.size
    ds = min(1.0, 185.0 / max(w, h))
    sw = max(4, round(w * ds))
    sh = max(4, round(h * ds))
    alpha = im.getchannel("A").resize((sw, sh), Image.Resampling.BILINEAR)
    px = alpha.load()

    # 按圆形核半径 rim 膨胀掩膜（与 dieCut.ts 一致）
    stride = sw + rim * 2 + 2
    rows = sh + rim * 2 + 2
    mask = bytearray(stride * rows)
    runs = [round(math.sqrt(rim * rim - dy * dy)) for dy in range(-rim, rim + 1)]
    for y in range(sh):
        x = 0
        while x < sw:
            if px[x, y] < 106:
                x += 1
                continue
            start = x
            x += 1
            while x < sw and px[x, y] >= 106:
                x += 1
            for i, r in enumerate(runs):
                base = (y + i + 1) * stride + rim + 1
                lo = base + start - r
                hi = base + x + r
                mask[lo:hi] = b"\x01" * (hi - lo)

    # BFS 统计连通块
    vis = bytearray(len(mask))
    comps: List[int] = []
    for idx in range(len(mask)):
        if not mask[idx] or vis[idx]:
            continue
        vis[idx] = 1
        stack = [idx]
        area = 0
        while stack:
            cur = stack.pop()
            area += 1
            for nxt in (cur + 1, cur - 1, cur + stride, cur - stride):
                if 0 <= nxt < len(mask) and mask[nxt] and not vis[nxt]:
                    vis[nxt] = 1
                    stack.append(nxt)
        comps.append(area)
    if not comps:
        return 0.0, 0
    comps.sort(reverse=True)
    return comps[0] / sum(comps), len(comps)


def clean_and_trim_sprite(im: Image.Image) -> Tuple[Image.Image, float, int]:
    """
    清洗单个 RGBA 精灵：
    1. 清除 alpha < 14 的极低杂散透明像素；
    2. 在中等分辨率下识别微小孤立飞点噪点（< 主体 0.4% 且不连通），回映射到原图剔除，
       避免孤立杂点拉大裁切框或污染邻居；
    3. 紧凑裁切四周空白并保留 4px 抗锯齿内边距；
    4. 运行 dieCut 连通性评估。
    """
    rgba = im.convert("RGBA")
    w, h = rgba.size
    a_band = rgba.getchannel("A")

    # 第一步：抑制极微弱半透明噪点
    cleaned_a = a_band.point(lambda a: 0 if a < 14 else a)
    rgba.putalpha(cleaned_a)

    # 第二步：在 256px 网格下检测孤立飞点噪点并剔除
    gw = min(256, w)
    gh = max(1, round(h * gw / w))
    small_a = cleaned_a.resize((gw, gh), Image.Resampling.BILINEAR)
    spx = small_a.load()
    vis = [[0] * gw for _ in range(gh)]
    comp_id = 0
    comp_sizes: Dict[int, int] = {}
    for y in range(gh):
        for x in range(gw):
            if spx[x, y] >= 32 and vis[y][x] == 0:
                comp_id += 1
                stack = [(x, y)]
                vis[y][x] = comp_id
                cnt = 0
                while stack:
                    cx, cy = stack.pop()
                    cnt += 1
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                        nx, ny = cx + dx, cy + dy
                        if 0 <= nx < gw and 0 <= ny < gh and vis[ny][nx] == 0 and spx[nx, ny] >= 32:
                            vis[ny][nx] = comp_id
                            stack.append((nx, ny))
                comp_sizes[comp_id] = cnt

    if comp_sizes:
        max_sz = max(comp_sizes.values())
        keep_ids = {cid for cid, sz in comp_sizes.items() if sz >= max(6, max_sz * 0.004)}
        if len(keep_ids) < len(comp_sizes):
            # 构造保留掩膜并轻微膨胀 1px 防止裁伤主轮廓柔边
            keep_mask = Image.new("L", (gw, gh), 0)
            kpx = keep_mask.load()
            for y in range(gh):
                for x in range(gw):
                    if vis[y][x] in keep_ids:
                        for dy in (-1, 0, 1):
                            for dx in (-1, 0, 1):
                                nx, ny = x + dx, y + dy
                                if 0 <= nx < gw and 0 <= ny < gh:
                                    kpx[nx, ny] = 255
            full_mask = keep_mask.resize((w, h), Image.Resampling.NEAREST)
            # 仅保留合法区域 alpha
            final_a = Image.composite(cleaned_a, Image.new("L", (w, h), 0), full_mask)
            rgba.putalpha(final_a)
            cleaned_a = final_a

    # 第三步：根据 alpha>=24 紧凑裁切，留 4px 柔边余量
    bbox = cleaned_a.point(lambda a: 255 if a >= 24 else 0).getbbox()
    if not bbox:
        raise RuntimeError("生成的透明精灵图为空白（无可见像素）")
    pad = 4
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(w, bbox[2] + pad)
    y1 = min(h, bbox[3] + pad)
    trimmed = rgba.crop((x0, y0, x1, y1))

    ratio, comps = analyze_diecut_connectivity(trimmed)
    return trimmed, ratio, comps


def pack_sprites_to_sheets(
    slug: str,
    items: Sequence[Tuple[SpriteSpec, Image.Image, float, int]],
    out_dir: Path,
) -> dict:
    """
    采用 4 列 × 3 行弹性格装箱（每张 1536×1024 最多放 12 个精灵，超过自动延展至 sheet-2.webp），
    确保每张图集都有 >=20px 透明安全槽、单张 WebP <= 540 KB，并输出精确像素坐标 atlas.json。
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    per_sheet = 12
    cols, rows = 4, 3
    # 计算每个槽的可用最大内容区域（四周均留 GUTTER_PX // 2，确保相邻精灵间距 >= GUTTER_PX）
    cell_w = (SHEET_WIDTH - GUTTER_PX * (cols + 1)) // cols  # (1536 - 100) // 4 = 359
    cell_h = (SHEET_HEIGHT - GUTTER_PX * (rows + 1)) // rows  # (1024 - 80) // 3 = 314

    atlas_sheets: Dict[str, dict] = {}
    atlas_sprites: Dict[str, dict] = {}

    num_sheets = math.ceil(len(items) / per_sheet)
    for sheet_idx in range(num_sheets):
        sheet_name = f"sheet-{sheet_idx + 1}"
        batch = items[sheet_idx * per_sheet : (sheet_idx + 1) * per_sheet]
        canvas = Image.new("RGBA", (SHEET_WIDTH, SHEET_HEIGHT), (0, 0, 0, 0))

        # 若这一页精灵数量 <= 8，动态升级为 4×2 大分辨率槽（约 359×482）提升精细度
        cur_cols = cols
        cur_rows = 2 if len(batch) <= 8 else rows
        cur_cell_w = (SHEET_WIDTH - GUTTER_PX * (cur_cols + 1)) // cur_cols
        cur_cell_h = (SHEET_HEIGHT - GUTTER_PX * (cur_rows + 1)) // cur_rows

        for slot_i, (spec, sprite_im, conn_ratio, comp_cnt) in enumerate(batch):
            r = slot_i // cur_cols
            c = slot_i % cur_cols
            slot_x = GUTTER_PX + c * (cur_cell_w + GUTTER_PX)
            slot_y = GUTTER_PX + r * (cur_cell_h + GUTTER_PX)

            sw, sh = sprite_im.size
            scale = min(cur_cell_w / sw, cur_cell_h / sh)
            tw = max(16, int(round(sw * scale)))
            th = max(16, int(round(sh * scale)))
            resized = sprite_im.resize((tw, th), Image.Resampling.LANCZOS)

            # 在槽内居中粘贴，确保透明间隙均匀充裕
            px = slot_x + (cur_cell_w - tw) // 2
            py = slot_y + (cur_cell_h - th) // 2
            canvas.paste(resized, (px, py), resized)

            atlas_sprites[spec.key] = {
                "sheet": sheet_name,
                "x": px,
                "y": py,
                "w": tw,
                "h": th,
                "bounds": [px, py, px + tw, py + th],
                "aspect": round(tw / th, 4),
                "mainComponentRatio": round(conn_ratio, 4),
                "components": comp_cnt,
            }

        # 自适应 WebP 质量保存，确保单张体积严格 <= MAX_SHEET_BYTES
        sheet_path = out_dir / f"{sheet_name}.webp"
        saved_bytes = 0
        used_quality = 86
        for q in (86, 82, 78, 74, 68, 62):
            canvas.save(sheet_path, format="WEBP", quality=q, method=6)
            saved_bytes = sheet_path.stat().st_size
            used_quality = q
            if saved_bytes <= MAX_SHEET_BYTES:
                break

        atlas_sheets[sheet_name] = {
            "path": f"/paper/books/{slug}/{sheet_name}.webp",
            "width": SHEET_WIDTH,
            "height": SHEET_HEIGHT,
            "bytes": saved_bytes,
            "webpQuality": used_quality,
        }

    atlas = {
        "schemaVersion": "1.0.0",
        "slug": slug,
        "sheets": atlas_sheets,
        "sprites": atlas_sprites,
    }
    atlas_path = out_dir / "atlas.json"
    atlas_path.write_text(json.dumps(atlas, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return atlas


def generate_book_art(
    slug: str,
    model: str,
    quality: str,
    cache_dir: Path,
    workers: int,
    force_sprites: Optional[set[str]] = None,
    repack_only: bool = False,
) -> dict:
    """为单本绘本并发生成或读取缓存精灵，并打包输出 WebP 图集与 atlas.json"""
    if slug not in BOOK_SPECS:
        raise ValueError(f"未知绘本 slug: {slug}")
    book = BOOK_SPECS[slug]
    book_src = BOOKS_SRC_DIR / slug
    book_cache = cache_dir / slug
    book_cache.mkdir(parents=True, exist_ok=True)

    api_key = None if repack_only else get_api_key()
    t_start = time.time()

    def build_one(spec: SpriteSpec) -> Tuple[SpriteSpec, Image.Image, float, int]:
        raw_png = book_cache / f"{spec.key}.png"
        need_gen = (not raw_png.exists()) or (force_sprites is not None and spec.key in force_sprites)
        if need_gen:
            if repack_only:
                raise FileNotFoundError(f"--repack-only 模式下缺少缓存精灵: {raw_png}")
            ref_paths = [book_src / fn for fn in spec.refs]
            full_prompt = f"{book.style_anchor} Subject: {spec.prompt} {COMMON_CONSTRAINTS}"
            t0 = time.time()
            img_bytes = call_image_edit(api_key or "", model, quality, full_prompt, ref_paths)
            raw_png.write_bytes(img_bytes)
            print(f"  [GEN] {slug}/{spec.key} ({time.time() - t0:.1f}s, {len(img_bytes)//1024}KB)", flush=True)
        else:
            print(f"  [CACHE] {slug}/{spec.key}", flush=True)

        with Image.open(raw_png) as raw_im:
            trimmed, conn_ratio, comp_cnt = clean_and_trim_sprite(raw_im)
        if conn_ratio < 0.90:
            print(
                f"  [WARN] {slug}/{spec.key} 连通度偏低: ratio={conn_ratio:.3f}, comps={comp_cnt}",
                flush=True,
            )
        return spec, trimmed, conn_ratio, comp_cnt

    results: List[Tuple[SpriteSpec, Image.Image, float, int]] = []
    if workers <= 1 or repack_only:
        for spec in book.sprites:
            results.append(build_one(spec))
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futs = [pool.submit(build_one, spec) for spec in book.sprites]
            for fut in futs:
                results.append(fut.result())

    out_dir = PAPER_OUT_DIR / slug
    atlas = pack_sprites_to_sheets(slug, results, out_dir)
    total_bytes = sum(s["bytes"] for s in atlas["sheets"].values())
    min_conn = min(sp["mainComponentRatio"] for sp in atlas["sprites"].values())
    print(
        f"[DONE] {slug}: {len(atlas['sprites'])} sprites -> {len(atlas['sheets'])} sheet(s), "
        f"{total_bytes / 1024:.1f} KB, min_conn={min_conn:.3f}, elapsed={time.time() - t_start:.1f}s",
        flush=True,
    )
    return atlas


def main() -> int:
    parser = argparse.ArgumentParser(description="生成 10 本幼儿启蒙 3D 机关书原画风透明纸艺精灵图集")
    parser.add_argument("--slug", action="append", help="指定生成某本绘本（可重复传入）")
    parser.add_argument("--all", action="store_true", help="生成全部 10 本绘本")
    parser.add_argument("--sprite", action="append", help="强制重新生成指定精灵 key（可重复传入）")
    parser.add_argument("--model", default=DEFAULT_MODEL, help=f"OpenAI 图像模型（默认 {DEFAULT_MODEL}）")
    parser.add_argument("--quality", default=DEFAULT_QUALITY, help=f"图像质量（默认 {DEFAULT_QUALITY}）")
    parser.add_argument("--workers", type=int, default=6, help="单书内并发生成线程数（默认 6）")
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR, help="原始 PNG 缓存目录")
    parser.add_argument("--repack-only", action="store_true", help="仅从本地缓存重新清洗并打包 WebP/atlas.json")
    parser.add_argument("--list", action="store_true", help="列出全部支持的绘本与精灵数")
    args = parser.parse_args()

    if args.list:
        for slug, spec in BOOK_SPECS.items():
            print(f"{slug}: {len(spec.sprites)} sprites -> {[s.key for s in spec.sprites]}")
        return 0

    slugs: List[str] = []
    if args.all:
        slugs = list(BOOK_SPECS.keys())
    elif args.slug:
        slugs = args.slug
    else:
        parser.error("请指定 --slug <slug> 或 --all")

    force_set = set(args.sprite) if args.sprite else None
    summary = {}
    for slug in slugs:
        atlas = generate_book_art(
            slug=slug,
            model=args.model,
            quality=args.quality,
            cache_dir=args.cache_dir,
            workers=args.workers,
            force_sprites=force_set,
            repack_only=args.repack_only,
        )
        summary[slug] = {
            "sheets": atlas["sheets"],
            "spriteCount": len(atlas["sprites"]),
            "minConn": min(sp["mainComponentRatio"] for sp in atlas["sprites"].values()),
        }

    print("\n=== 生成汇总 ===")
    grand = 0
    for slug, info in summary.items():
        b = sum(s["bytes"] for s in info["sheets"].values())
        grand += b
        print(f"  {slug:24s} sprites={info['spriteCount']:2d}  size={b/1024:6.1f} KB  minConn={info['minConn']:.3f}")
    print(f"总图集体积: {grand/1024/1024:.2f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
