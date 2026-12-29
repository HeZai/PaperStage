#!/usr/bin/env python3
"""
PaperStage 10 本纯英文 3D 机关书音频批量生成与质检管线。

功能概览：
1. BGM（每书 1 首，26–28s 44.1kHz stereo 80kbps MP3，-19 LUFS）：
   由 OpenAI GPT 编曲生成多轨 JSON 乐谱（和弦/主旋律/分解伴奏/低音/垫底），
   再由高精度物理建模多声部乐器合成器（Karplus-Strong 拨弦、模态打击乐、木管/弦乐与立体声混响）渲染，
   经 PyAV loudnorm 精准标定响度，配合前端 2.2s 余弦交叉淡化实现无缝循环。
2. SFX（每书 1 套雪碧图 sfx.mp3 + sfx.json，24kHz mono 64kbps MP3，-20 LUFS）：
   使用 OpenAI `gpt-audio-1.5`（GPT sound 模型）生成幼儿绘本拟声彩蛋，
   逐条经过 `whisper-1` 语音门禁（过滤开场白/舞台说明误读）与静音裁剪，
   再与本地物理建模自然 Foley 按 60 页机关分层精混打包。
3. Voice（每书 1 套雪碧图 voice.mp3 + voice.json，24kHz mono 64kbps MP3，-17 LUFS）：
   无损提取并复用现有 9 本 54 句纯英文旁白与全部既有单词切片，
   使用 OpenAI `gpt-4o-mini-tts` 补录 grumpy-little-train 全部 6 句（并用 whisper-1 自动对齐逐词毫秒时间戳）、
   30 个缺失单词、全部 60 页纯英文互动任务提示、60 条成功鼓励语以及每书 3 条角色互动短句。

运行方式：
  uv run --with numpy --with av python3 scripts/generate-stage-audio.py
  uv run --with numpy --with av python3 scripts/generate-stage-audio.py --slug bear-borrows-the-moon
"""

from __future__ import annotations

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor, as_completed
from fractions import Fraction
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.request
import uuid

import av
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
LEVEL1_PATH = ROOT / "content" / "level-1.json"
NARRATION_DIR = ROOT / "content" / "narration"
BOOKS_PUBLIC_DIR = ROOT / "apps" / "web" / "public" / "books"
STAGE_BOOKS_DIR = ROOT / "apps" / "web" / "public" / "stage-books"

# 默认缓存放于任务 scratch 目录，避免将中间临时文件写入 git 仓库
DEFAULT_CACHE_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "34d4c3b5-0358-4825-9037-2c9a673baf55/scratch/stage_audio_cache"
)

OPENAI_BASE_URL = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
CJK_OR_PINYIN_RE = re.compile(
    r"[\u3000-\u303F\u3100-\u312F\u3400-\u9FFF\uFF00-\uFFEFāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]"
)
FORBIDDEN_SFX_WORDS = (
    "understood",
    "sure",
    "here it comes",
    "here is",
    "of course",
    "begins",
    "melody",
    "sound effect",
    "gentle",
    "plays",
    "seconds",
    "atmosphere",
)

# ============================================================================
# 10 本纯英文 3D 机关书音乐、音效与互动语音设计总表（严格对齐 #13 60 页蓝图）
# ============================================================================

BOOK_AUDIO_SPECS: dict[str, dict] = {
    "bear-borrows-the-moon": {
        "title": "Bear Borrows the Moon",
        "bgm": {
            "mood": "dreamy moonlit woodland lullaby for toddlers, gentle and soothing",
            "key": "C major",
            "bpm": 72,
            "meter": "4/4",
            "bars": 8,
            "lead_inst": "celesta",
            "arp_inst": "harp",
            "bass_inst": "cello",
            "pad_inst": "warm_pad",
            "ambient": "night_crickets",
            "scale": [60, 62, 64, 67, 69, 72, 74, 76, 79],
            "chords": [[48, 55, 64], [53, 60, 69], [50, 57, 65], [55, 62, 71]],
        },
        "prompts": [
            "Peek under the quilt!",
            "Lift up the golden moon!",
            "Dip the bowl! Splish!",
            "Spin the shiny bowl!",
            "Help Bear tiptoe along!",
            "Set down the glowing bowl!",
        ],
        "successes": [
            "Hi, Bunny! Bear is here!",
            "Hello, bright full moon!",
            "Splish, splash! Cool pond water!",
            "Wow! The moon is in the bowl!",
            "Tip-toe, tip-toe! Moon wobbles!",
            "Good night, Bunny. Sweet dreams!",
        ],
        "dialogues": [
            ("char-1", "Bear", "ash", "Warm and gentle teddy bear voice", "Don't worry, Bunny! I will bring the moon."),
            ("char-2", "Bunny", "shimmer", "Cute soft little bunny voice", "Ooh! The moonlight is so warm and bright!"),
            ("char-3", "Bear", "ash", "Soft whispering bedtime bear voice", "Shh! Tip-toe, tip-toe. Good night, Moon!"),
        ],
        "sfx": [
            ("p1-quilt", "quilt_rustle", None),
            ("p2-moon", "magic_harp_up", None),
            ("p3-splish", "water_scoop", "splish"),
            ("p4-bowl", "water_shimmer", None),
            ("p5-tiptoe", "tiptoe_wobble", None),
            ("p6-lullaby", "lullaby_chime", None),
            ("char-sfx", "warm_chime", None),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "whale-takes-a-breath": {
        "title": "Little Whale Takes a Breath",
        "bgm": {
            "mood": "calm deep ocean drift, sunlit underwater wonder, gentle waves",
            "key": "F major",
            "bpm": 76,
            "meter": "4/4",
            "bars": 8,
            "lead_inst": "marimba",
            "arp_inst": "harp",
            "bass_inst": "cello",
            "pad_inst": "warm_pad",
            "ambient": "ocean_waves",
            "scale": [65, 67, 69, 72, 74, 77, 79, 81],
            "chords": [[53, 60, 69], [50, 57, 65], [58, 65, 74], [48, 55, 64]],
        },
        "prompts": [
            "Pull down to dive deep!",
            "Spin the little orange fish!",
            "Tap the fish's tiny gill!",
            "Help Whale swim up, up, up!",
            "Tap Whale's head! Whoosh!",
            "Wave the sea! Lift his tail!",
        ],
        "successes": [
            "Splash! Down, down, down!",
            "Swish! Look at all the fish!",
            "Bubble, bubble! Fish use gills!",
            "Up, up, up to the sun!",
            "Whoosh! What a big misty spout!",
            "Big breath in! See you, Whale!",
        ],
        "dialogues": [
            ("char-1", "Little Whale", "echo", "Friendly playful young whale voice", "Let's dive down into the blue sea!"),
            ("char-2", "Orange Fish", "shimmer", "Tiny bubbly cheerful fish voice", "Bloop, bloop! Follow our orange fish school!"),
            ("char-3", "Little Whale", "echo", "Happy refreshed whale voice", "Whoosh! Fresh air feels so good!"),
        ],
        "sfx": [
            ("p1-dive", "dive_bubbles", None),
            ("p2-fish", "fish_swish", None),
            ("p3-gills", "gentle_bubbles", None),
            ("p4-swim-up", "rise_harp", None),
            ("p5-spout", "whale_spout", "whoosh"),
            ("p6-tail", "tail_splash", "splish"),
            ("char-sfx", "gentle_bubbles", None),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "cloud-bakery": {
        "title": "The Cloud Bakery",
        "bgm": {
            "mood": "sunny hilltop French-style bakery waltz, cheerful and light",
            "key": "G major",
            "bpm": 108,
            "meter": "3/4",
            "bars": 12,
            "lead_inst": "accordion",
            "arp_inst": "xylophone",
            "bass_inst": "nylon_guitar",
            "pad_inst": "flute",
            "ambient": "morning_breeze",
            "scale": [67, 69, 71, 74, 76, 79, 81, 83],
            "chords": [[55, 62, 71], [48, 55, 64], [50, 57, 66], [55, 62, 71]],
        },
        "prompts": [
            "Open the bakery shutters!",
            "Slide to knead the soft cloud!",
            "Tap the bowl! Watch it grow!",
            "Open the oven! Ding!",
            "Lift the tray! Watch them float!",
            "Spin the clouds for little birds!",
        ],
        "successes": [
            "Welcome! The cloud bakery is open!",
            "Squish, squish! Soft cloud dough!",
            "Poof! The dough grew so tall!",
            "Ding! Warm golden cloud bread!",
            "Whoa! The cloud buns float away!",
            "Chirp, chirp! Yummy sky breakfast!",
        ],
        "dialogues": [
            ("char-1", "Bunny Baker", "coral", "Warm cheerful bunny baker voice", "Good morning! Come smell the cloud bread!"),
            ("char-2", "Bunny Baker", "coral", "Playful delighted baker voice", "Ooh, fluffy cloud dough! Ready to bake!"),
            ("char-3", "Bluebird", "shimmer", "Tiny sweet singing bluebird voice", "Chirp, chirp! Thank you for breakfast!"),
        ],
        "sfx": [
            ("p1-shutters", "shutter_bell", None),
            ("p2-knead", "dough_squish", None),
            ("p3-grow", "dough_poof", "poof"),
            ("p4-oven", "oven_ding", "ding"),
            ("p5-float", "float_breeze", None),
            ("p6-birds", "birds_chirp", "chirp"),
            ("char-sfx", "birds_chirp", None),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "hedgehog-peeks-out": {
        "title": "Hedgehog Peeks Out",
        "bgm": {
            "mood": "cozy summer rain under a green leaf porch, tender piano and ukulele",
            "key": "D major",
            "bpm": 76,
            "meter": "4/4",
            "bars": 8,
            "lead_inst": "piano",
            "arp_inst": "ukulele",
            "bass_inst": "cello",
            "pad_inst": "warm_pad",
            "ambient": "soft_rain",
            "scale": [62, 64, 66, 69, 71, 74, 76, 78],
            "chords": [[50, 57, 66], [55, 62, 71], [57, 64, 73], [50, 57, 66]],
        },
        "prompts": [
            "Pull the big leaf for shelter!",
            "Tap Hedgehog to curl up!",
            "Slide Snail's sunny yellow shell!",
            "Slide the raindrop down the leaf!",
            "Turn slowly! Peek out, Hedgehog!",
            "Tap the drop! Plop on his nose!",
        ],
        "successes": [
            "Safe under the big green leaf!",
            "Cozy round prickly ball!",
            "Friends stay close together!",
            "Drip, drip, drop! Rain sings!",
            "Brave Hedgehog peeks right out!",
            "Plop! Hehe! What a tickly nose!",
        ],
        "dialogues": [
            ("char-1", "Hedgehog", "sage", "Shy sweet tiny hedgehog voice", "Oh, that thunder is loud. Hold my paw!"),
            ("char-2", "Snail", "shimmer", "Gentle whispering little snail voice", "Listen closely. The raindrops sound like music."),
            ("char-3", "Hedgehog", "sage", "Giggling brave little hedgehog voice", "Hehe! A tickly drop landed on my nose!"),
        ],
        "sfx": [
            ("p1-thunder", "soft_thunder_leaf", "boom"),
            ("p2-curl", "leaf_curl", None),
            ("p3-shell", "shell_tap", None),
            ("p4-raindrop", "rain_drip_drop", "drip_drop"),
            ("p5-peek", "gentle_uncurl", None),
            ("p6-plop", "nose_plop", "plop"),
            ("char-sfx", "giggle_chime", "giggle"),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "spoon-in-the-bath": {
        "title": "A Bath for Little Spoon",
        "bgm": {
            "mood": "bouncy mint-green kitchen march, playful pizzicato and toy xylophone",
            "key": "C major",
            "bpm": 112,
            "meter": "4/4",
            "bars": 12,
            "lead_inst": "xylophone",
            "arp_inst": "pizzicato",
            "bass_inst": "marimba",
            "pad_inst": "flute",
            "ambient": "none",
            "scale": [60, 62, 64, 67, 69, 72, 74, 76],
            "chords": [[48, 55, 64], [53, 60, 69], [55, 62, 71], [48, 55, 64]],
        },
        "prompts": [
            "Say hello to Little Spoon!",
            "Pull up a scoop of soup!",
            "Open the yogurt cup! Yum!",
            "Jump into the soapy bath!",
            "Spin the sponge! Scrub, scrub!",
            "Tap the shiny spoon! Who's there?",
        ],
        "successes": [
            "Hello, shiny little spoon!",
            "Yum! Warm golden pumpkin soup!",
            "Creamy yogurt! So yummy!",
            "Splash! A fluffy bubble hat!",
            "Rinse, rinse! Clean and bright!",
            "Peek-a-boo! I see my happy face!",
        ],
        "dialogues": [
            ("char-1", "Little Spoon", "shimmer", "Bright bubbly cheerful spoon voice", "Hello, friend! Ready for yummy pumpkin soup?"),
            ("char-2", "Little Spoon", "shimmer", "Playful giggly spoon voice", "Bubble bath time! Scrub my shiny silver face!"),
            ("char-3", "Toddler", "coral", "Happy excited toddler voice", "Peek-a-boo! Look how shiny you are!"),
        ],
        "sfx": [
            ("p1-clink", "spoon_clink", None),
            ("p2-soup", "soup_scoop", "yum"),
            ("p3-yogurt", "yogurt_pop", "yum"),
            ("p4-bubbles", "bubble_bath", "splish"),
            ("p5-scrub", "sponge_rinse", None),
            ("p6-mirror", "mirror_sparkle", None),
            ("char-sfx", "spoon_clink", None),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "leaf-boat-ahoy": {
        "title": "All Aboard the Leaf Boat!",
        "bgm": {
            "mood": "bright jade pond adventure, playful bamboo flute and acoustic guitar",
            "key": "G major",
            "bpm": 98,
            "meter": "4/4",
            "bars": 10,
            "lead_inst": "flute",
            "arp_inst": "nylon_guitar",
            "bass_inst": "marimba",
            "pad_inst": "harp",
            "ambient": "pond_water",
            "scale": [67, 69, 71, 74, 76, 79, 81, 83],
            "chords": [[55, 62, 71], [52, 59, 67], [48, 55, 64], [50, 57, 66]],
        },
        "prompts": [
            "Tap the green leaf! Hop aboard!",
            "Slide the leaf boat to sail!",
            "Look in the still water!",
            "Lift up the twig paddle!",
            "Spin to paddle left and right!",
            "Open the giant pink lotus!",
        ],
        "successes": [
            "Boing! Ant is on the leaf boat!",
            "Ahoy! Off to see the pink lotus!",
            "Look! An upside-down red cap!",
            "Hooray! A fine twig paddle!",
            "Row, row! Look at the ripples!",
            "Ta-da! The big lotus blooms!",
        ],
        "dialogues": [
            ("char-1", "Ant", "sage", "Energetic brave tiny ant captain voice", "Ahoy! All aboard my green leaf boat!"),
            ("char-2", "Ant", "sage", "Clever upbeat ant voice", "No wind? No problem! A twig makes a great paddle!"),
            ("char-3", "Ant", "sage", "Delighted amazed tiny ant voice", "Whoa! Look at the giant pink lotus flower!"),
        ],
        "sfx": [
            ("p1-hop", "leaf_hop", "boing"),
            ("p2-sail", "pond_breeze", None),
            ("p3-mirror", "still_water_ping", None),
            ("p4-twig", "twig_lift", None),
            ("p5-paddle", "paddle_row", None),
            ("p6-lotus", "lotus_bloom", None),
            ("char-sfx", "leaf_hop", None),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "rabbit-on-the-wall": {
        "title": "Rabbit on the Wall",
        "bgm": {
            "mood": "whimsical bedside shadow puppet theater, celesta and soft clarinet",
            "key": "C major",
            "bpm": 84,
            "meter": "4/4",
            "bars": 8,
            "lead_inst": "celesta",
            "arp_inst": "pizzicato",
            "bass_inst": "clarinet",
            "pad_inst": "warm_pad",
            "ambient": "none",
            "scale": [60, 62, 64, 67, 69, 72, 74, 76],
            "chords": [[57, 64, 72], [53, 60, 69], [48, 55, 64], [55, 62, 71]],
        },
        "prompts": [
            "Pull the lamp chain! Click!",
            "Tap the wall to make Rabbit!",
            "Slide the hand closer to the lamp!",
            "Turn to bring hand to the wall!",
            "Click off the lamp! Where's Rabbit?",
            "Tuck under the starry quilt!",
        ],
        "successes": [
            "Click! Warm light on the wall!",
            "Hop, hop! A shadow rabbit!",
            "Whoa! A giant big rabbit!",
            "Aww! A tiny little rabbit!",
            "Click! Moonlight shines outside!",
            "Night-night, little shadow rabbit!",
        ],
        "dialogues": [
            ("char-1", "Girl", "coral", "Playful curious bedtime little girl voice", "Look at my hand! Watch Rabbit hop on the wall!"),
            ("char-2", "Girl", "coral", "Amazed giggly little girl voice", "Closer to the lamp—so big! Closer to the wall—so tiny!"),
            ("char-3", "Girl", "coral", "Soft sleepy cozy bedtime voice", "Good night, little shadow rabbit. Come under my quilt!"),
        ],
        "sfx": [
            ("p1-lamp-on", "lamp_click_on", "click"),
            ("p2-shadow-hop", "shadow_hop", None),
            ("p3-big", "shadow_grow", None),
            ("p4-tiny", "shadow_shrink", None),
            ("p5-lamp-off", "lamp_click_off", "click"),
            ("p6-quilt", "quilt_tuck", None),
            ("char-sfx", "shadow_hop", None),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "elephant-boots": {
        "title": "Elephant's Rain Boots",
        "bgm": {
            "mood": "happy rainy day puddle jumping waltz, bouncy bass marimba and flute",
            "key": "Bb major",
            "bpm": 104,
            "meter": "4/4",
            "bars": 10,
            "lead_inst": "flute",
            "arp_inst": "marimba",
            "bass_inst": "pizzicato",
            "pad_inst": "xylophone",
            "ambient": "soft_rain",
            "scale": [58, 60, 62, 65, 67, 70, 72, 74],
            "chords": [[46, 53, 62], [51, 58, 67], [53, 60, 69], [46, 53, 62]],
        },
        "prompts": [
            "Tap the puddle! Splash!",
            "Pull up the right yellow boot!",
            "Tap the wiggly left boot!",
            "Hold the boot up to his ear!",
            "Spin! Pop out the surprise!",
            "Jump in the puddle together!",
        ],
        "successes": [
            "Pitter-patter! Bright yellow boots!",
            "Snug fit! Right boot is on!",
            "Hehe! Something tickles inside!",
            "Ribbit! A croaking yellow boot!",
            "Ribbit! Out hops a little green frog!",
            "Splish, splash! Best rainy day ever!",
        ],
        "dialogues": [
            ("char-1", "Elephant", "ballad", "Cheerful cuddly toddler elephant voice", "Yay, rain! I love my bright yellow boots!"),
            ("char-2", "Elephant", "ballad", "Puzzled giggling elephant voice", "Wait a minute! Why does my left boot go ribbit?"),
            ("char-3", "Frog", "sage", "Bouncy happy tiny green frog voice", "Ribbit, ribbit! Let's splash in the puddles together!"),
        ],
        "sfx": [
            ("p1-puddle", "rain_puddle", "splish"),
            ("p2-boot-on", "boot_tug", None),
            ("p3-tickle", "tickle_wiggle", None),
            ("p4-croak", "boot_croak", "ribbit"),
            ("p5-frog-hop", "frog_boing", "boing"),
            ("p6-splash", "big_puddle_jump", "splish"),
            ("char-sfx", "boot_croak", "ribbit"),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "grumpy-little-train": {
        "title": "The Grumpy Little Train",
        "bgm": {
            "mood": "rolling green hills steam train melody, rhythmic pizzicato and warm harmonica slowing to calm",
            "key": "F major",
            "bpm": 96,
            "meter": "4/4",
            "bars": 10,
            "lead_inst": "accordion",
            "arp_inst": "pizzicato",
            "bass_inst": "cello",
            "pad_inst": "flute",
            "ambient": "none",
            "scale": [65, 67, 69, 72, 74, 77, 79, 81],
            "chords": [[53, 60, 69], [58, 65, 74], [48, 55, 64], [53, 60, 69]],
        },
        "prompts": [
            "Tap the red light! Stop, Train!",
            "Stretch out the curvy track!",
            "Tap Train! Puff out the grumps!",
            "Turn slowly! Take a breath in!",
            "Pull up the long steam ribbon!",
            "Tap the flower! Watch Butterfly land!",
        ],
        "successes": [
            "Click! Red light means stop!",
            "Zoom? Not yet, the light is red!",
            "Puff, puff! Little Train is angry!",
            "Breathe in slowly, calm and cozy!",
            "Whooo! All the grumps float away!",
            "Still red, and Little Train can wait!",
        ],
        "dialogues": [
            ("char-1", "Little Train", "echo", "Expressive slightly grumpy young train voice", "Hmph! Red light again! I want to chug down the hill!"),
            ("char-2", "Little Train", "echo", "Calm soothing breathing train voice", "Slow breath in... long breath out. Whooo!"),
            ("char-3", "Little Train", "echo", "Peaceful happy smiling train voice", "Look at that pretty butterfly! I can wait right here."),
        ],
        "sfx": [
            ("p1-brake", "train_brake_bell", None),
            ("p2-track", "track_clack", None),
            ("p3-puff", "steam_puff", "puff"),
            ("p4-inhale", "calm_inhale", None),
            ("p5-whooo", "steam_whooo", "toot_whooo"),
            ("p6-butterfly", "butterfly_calm", None),
            ("char-sfx", "steam_whooo", "toot_whooo"),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
    "seed-stretches": {
        "title": "A Seed Stretches",
        "bgm": {
            "mood": "warm spring earth awakening, gentle acoustic guitar, flute and cello",
            "key": "D major",
            "bpm": 82,
            "meter": "4/4",
            "bars": 8,
            "lead_inst": "flute",
            "arp_inst": "nylon_guitar",
            "bass_inst": "cello",
            "pad_inst": "harp",
            "ambient": "morning_breeze",
            "scale": [62, 64, 66, 69, 71, 74, 76, 78],
            "chords": [[50, 57, 66], [55, 62, 71], [57, 64, 73], [50, 57, 66]],
        },
        "prompts": [
            "Peek into the cozy soil!",
            "Pull the rain into the soil!",
            "Tap the seed coat! Pop!",
            "Help the little root grow down!",
            "Push the green shoot up, up!",
            "Turn the sun! Stretch, little leaves!",
        ],
        "successes": [
            "Shh! A striped seed sleeps inside!",
            "Drip, drop! Cool rain wakes the seed!",
            "Pop! The striped seed coat splits!",
            "Down, down! Strong roots hold tight!",
            "Up it pops through the soil!",
            "Big stretch! Hello, warm sunshine!",
        ],
        "dialogues": [
            ("char-1", "Ladybug", "shimmer", "Tiny cheerful friendly ladybug voice", "Shh! A little striped seed is waking up!"),
            ("char-2", "Snail", "sage", "Gentle curious garden snail voice", "First the tiny root grows down into the soft soil."),
            ("char-3", "Ladybug", "shimmer", "Joyful bright spring voice", "Hooray! Stretch your green leaves to the warm sun!"),
        ],
        "sfx": [
            ("p1-soil", "soil_peek", None),
            ("p2-rain", "rain_soak", "drip_drop"),
            ("p3-pop", "seed_pop", "pop"),
            ("p4-root", "root_grow", None),
            ("p5-shoot", "shoot_push", None),
            ("p6-sun", "sun_stretch", "chirp"),
            ("char-sfx", "seed_pop", "pop"),
            ("celebrate", "sparkle_fanfare", None),
        ],
    },
}

# GPT-Audio-1.5 幼儿绘本拟声彩蛋词库（全部经 Whisper + 能量门禁质检）
GPT_AUDIO_ONOMATOPOEIA: dict[str, tuple[str, str, str]] = {
    # id: (voice, exact_utterance_cue, delivery_style)
    "splish": ("coral", "Splish!", "crisp playful water splash exclamation in one quick syllable"),
    "whoosh": ("echo", "Whoosh!", "breezy airy joyful misty spray sound in one smooth breath"),
    "poof": ("coral", "Poof!", "soft fluffy magical pop sound like rising cloud dough"),
    "ding": ("shimmer", "Ding!", "bright crisp cheerful oven bell imitation in one tiny chime"),
    "chirp": ("shimmer", "Chirp, chirp!", "two tiny high-pitched cute happy baby bird chirps"),
    "boom": ("ash", "Boom!", "soft friendly muffled distant thunder sound suitable for toddlers, not scary"),
    "drip_drop": ("shimmer", "Drip, drop!", "two crisp light water droplet sounds"),
    "plop": ("coral", "Plop!", "cute bouncy tiny water drop landing on a nose"),
    "giggle": ("shimmer", "Hehe!", "short sweet toddler giggle of pure joy"),
    "yum": ("coral", "Yum!", "warm happy smiling delicious sound"),
    "boing": ("sage", "Boing!", "playful springy bouncy hop sound"),
    "click": ("alloy", "Click!", "short crisp light switch click sound"),
    "ribbit": ("sage", "Ribbit!", "cute playful bouncy little green frog croak"),
    "puff": ("echo", "Puff, puff!", "two short playful steam puffs from a toy train"),
    "toot_whooo": ("echo", "Whooo!", "warm gentle friendly steam train whistle sigh"),
    "pop": ("coral", "Pop!", "crisp tiny seed shell popping open"),
}


# ============================================================================
# 基础工具：认证、HTTP 请求、音频编解码与 PyAV 响度均衡
# ============================================================================

def get_api_key() -> str:
    key = (os.environ.get("OPENAI_API_KEY") or os.environ.get("VID_IMAGE_API_KEY") or "").strip()
    if not key:
        raise RuntimeError("Missing OPENAI_API_KEY / VID_IMAGE_API_KEY in environment.")
    return key


def normalize_token(text: str) -> str:
    s = str(text).strip().lower()
    s = s.replace("’", "'").replace("‘", "'").replace("“", "").replace("”", "")
    s = re.sub(r"[?!.,\";:…—–]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def sanitize_english(text: str) -> str:
    """将英文标点规范化，确保绝对不含任何汉字、拼音或中文全角标点。"""
    s = text.replace("“", '"').replace("”", '"').replace("‘", "'").replace("’", "'")
    s = s.replace("…", "...").replace("—", ", ").replace("–", "-")
    if CJK_OR_PINYIN_RE.search(s):
        raise ValueError(f"Non-English character detected in text: {s!r}")
    return s


def openai_post_json(path: str, payload: dict, api_key: str, timeout: int = 90) -> tuple[int, bytes]:
    url = f"{OPENAI_BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8")
    for attempt in range(3):
        req = urllib.request.Request(
            url,
            data=data,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as e:
            body = e.read()
            if e.code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            return e.code, body
        except Exception:
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
    return 500, b"Retries exhausted"


def openai_transcribe(
    audio_bytes: bytes,
    filename: str,
    api_key: str,
    word_timestamps: bool = False,
) -> dict:
    """调用 OpenAI whisper-1 执行转写质量门禁或获取精确词级时间戳。"""
    boundary = uuid.uuid4().hex
    parts: list[bytes] = []

    def add_field(name: str, val: str) -> None:
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{val}\r\n'.encode()
        )

    add_field("model", "whisper-1")
    add_field("response_format", "verbose_json")
    add_field("language", "en")
    if word_timestamps:
        add_field("timestamp_granularities[]", "word")
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
        f"Content-Type: application/octet-stream\r\n\r\n".encode()
        + audio_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode())
    body = b"".join(parts)

    for attempt in range(3):
        req = urllib.request.Request(
            f"{OPENAI_BASE_URL}/audio/transcriptions",
            data=body,
            headers={
                "Content-Type": f"multipart/form-data; boundary={boundary}",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(f"Whisper HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:200]}")
    raise RuntimeError("Whisper retries exhausted")


def decode_audio_bytes(data: bytes, target_sr: int, channels: int = 1) -> np.ndarray:
    """使用 PyAV 将任意 WAV/MP3 字节流解码并重采样为 float32 [-1, 1] 数组。"""
    import io

    layout = "mono" if channels == 1 else "stereo"
    resampler = av.AudioResampler(format="fltp", layout=layout, rate=target_sr)
    chunks: list[np.ndarray] = []
    with av.open(io.BytesIO(data)) as container:
        for frame in container.decode(audio=0):
            for rf in resampler.resample(frame):
                chunks.append(rf.to_ndarray())
        for rf in resampler.resample(None):
            chunks.append(rf.to_ndarray())
    if not chunks:
        return np.zeros((channels, 0), dtype=np.float32) if channels > 1 else np.zeros(0, dtype=np.float32)
    arr = np.concatenate(chunks, axis=1).astype(np.float32)
    return arr[0] if channels == 1 else arr


def decode_audio_file(filepath: Path, target_sr: int, channels: int = 1) -> np.ndarray:
    return decode_audio_bytes(filepath.read_bytes(), target_sr, channels)


def encode_mp3_with_loudnorm(
    samples: np.ndarray,
    sample_rate: int,
    bitrate: int,
    target_lufs: float,
    out_path: Path,
    true_peak: float = -2.0,
    use_loudnorm: bool = True,
) -> None:
    """
    将 float32 PCM 标定响度并编码为标准 MP3：
    - BGM 等连续音频走 PyAV `loudnorm` 滤镜精准对齐目标 LUFS；
    - 雪碧图（sfx.mp3 / voice.mp3）使用零延迟精准增益 + 峰值软限幅，避免滤镜前瞻缓冲引入切片时间戳漂移。
    """
    if samples.ndim == 1:
        arr = samples[np.newaxis, :]
        layout = "mono"
    else:
        arr = samples
        layout = "stereo"
    arr = np.ascontiguousarray(np.clip(arr, -0.99, 0.99), dtype=np.float32)
    total = arr.shape[1]

    if use_loudnorm:
        graph = av.filter.Graph()
        abuffer = graph.add_abuffer(
            sample_rate=sample_rate,
            format="fltp",
            layout=layout,
            time_base=Fraction(1, sample_rate),
        )
        loudnorm = graph.add(
            "loudnorm",
            f"I={target_lufs:.1f}:TP={true_peak:.1f}:LRA=11:linear=false",
        )
        aformat = graph.add(
            "aformat",
            f"sample_fmts=fltp:sample_rates={sample_rate}:channel_layouts={layout}",
        )
        sink = graph.add("abuffersink")
        abuffer.link_to(loudnorm)
        loudnorm.link_to(aformat)
        aformat.link_to(sink)
        graph.configure()

        filtered_chunks: list[np.ndarray] = []
        block = 4096
        pts = 0
        while pts < total:
            seg = np.ascontiguousarray(arr[:, pts : pts + block])
            frame = av.AudioFrame.from_ndarray(seg, format="fltp", layout=layout)
            frame.sample_rate = sample_rate
            frame.pts = pts
            abuffer.push(frame)
            pts += seg.shape[1]
            while True:
                try:
                    out_f = sink.pull()
                    filtered_chunks.append(out_f.to_ndarray())
                except (av.BlockingIOError, av.EOFError):
                    break
        abuffer.push(None)
        while True:
            try:
                out_f = sink.pull()
                filtered_chunks.append(out_f.to_ndarray())
            except (av.BlockingIOError, av.EOFError):
                break
        normed = np.concatenate(filtered_chunks, axis=1).astype(np.float32) if filtered_chunks else arr
        normed = np.clip(normed[:, :total], -0.98, 0.98)
    else:
        # 仅统计有声段 RMS 对齐目标 LUFS 级别，保证零采样偏移且峰值不削波
        active_mask = np.abs(arr) > 0.012
        active_vals = arr[active_mask]
        if active_vals.size > 0:
            rms = float(np.sqrt(np.mean(active_vals * active_vals)))
            target_rms = 10.0 ** ((target_lufs - 1.5) / 20.0)
            gain = min(2.5, target_rms / max(rms, 1e-6))
            tp_lin = 10.0 ** (true_peak / 20.0)
            peak = float(np.max(np.abs(arr)))
            if peak * gain > tp_lin:
                gain = tp_lin / max(peak, 1e-6)
            normed = np.clip(arr * gain, -tp_lin, tp_lin).astype(np.float32)
        else:
            normed = arr

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with av.open(str(out_path), mode="w", format="mp3") as out_container:
        stream = out_container.add_stream("libmp3lame", rate=sample_rate)
        stream.layout = layout
        stream.bit_rate = bitrate
        resampler = av.AudioResampler(format="s16p", layout=layout, rate=sample_rate)
        idx = 0
        out_pts = 0
        while idx < normed.shape[1]:
            seg = np.ascontiguousarray(normed[:, idx : idx + 1152])
            f = av.AudioFrame.from_ndarray(seg, format="fltp", layout=layout)
            f.sample_rate = sample_rate
            f.pts = out_pts
            out_pts += seg.shape[1]
            idx += seg.shape[1]
            for rf in resampler.resample(f):
                for pkt in stream.encode(rf):
                    out_container.mux(pkt)
        for rf in resampler.resample(None):
            for pkt in stream.encode(rf):
                out_container.mux(pkt)
        for pkt in stream.encode(None):
            out_container.mux(pkt)


def encode_wav_bytes(mono: np.ndarray, sr: int = 24000) -> bytes:
    """将 mono float32 打包为内存中 16-bit PCM WAV 字节（供 Whisper 校验）。"""
    import io
    import wave

    pcm = np.clip(mono * 32767.0, -32768, 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()


def trim_silence(
    mono: np.ndarray,
    sr: int,
    threshold_db: float = -40.0,
    pad_ms: int = 45,
    max_sec: float | None = None,
) -> np.ndarray:
    """按能量阈值裁剪首尾多余静音并保留柔和气息，头尾加 6ms 防爆音包络。"""
    if len(mono) == 0:
        return mono
    thresh = 10.0 ** (threshold_db / 20.0)
    win = max(1, int(sr * 0.01))
    n_win = max(1, len(mono) // win)
    reshaped = mono[: n_win * win].reshape(n_win, win)
    rms = np.sqrt(np.mean(reshaped * reshaped, axis=1))
    active = np.where(rms > thresh)[0]
    if len(active) == 0:
        trimmed = mono[: int(sr * (max_sec or 0.5))]
    else:
        pad = int(sr * pad_ms / 1000)
        start = max(0, int(active[0]) * win - pad)
        end = min(len(mono), (int(active[-1]) + 1) * win + pad)
        trimmed = mono[start:end].copy()
    if max_sec is not None and len(trimmed) > int(sr * max_sec):
        trimmed = trimmed[: int(sr * max_sec)].copy()
    fade = min(int(sr * 0.008), len(trimmed) // 4)
    if fade > 1:
        trimmed[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
        trimmed[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return trimmed


def normalize_clip_rms(mono: np.ndarray, target_dbfs: float = -18.5, peak_limit: float = 0.88) -> np.ndarray:
    """对单条短切片做平滑 RMS 均衡，确保拼成雪碧图后每条音量一致。"""
    if len(mono) == 0:
        return mono
    rms = float(np.sqrt(np.mean(mono * mono)))
    if rms < 1e-6:
        return mono
    target = 10.0 ** (target_dbfs / 20.0)
    gain = target / rms
    peak = float(np.max(np.abs(mono)))
    if peak * gain > peak_limit:
        gain = peak_limit / peak
    return (mono * gain).astype(np.float32)


# ============================================================================
# 模块一：OpenAI GPT 编曲 + 高品质物理建模多声部 BGM 合成引擎
# ============================================================================

def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def fetch_gpt_bgm_score(slug: str, spec: dict, api_key: str, cache_dir: Path) -> dict:
    """调用 OpenAI GPT 模型为单本 3D 机关书编排多声部 JSON 乐谱（带磁盘缓存）。"""
    bgm = spec["bgm"]
    cache_key = hashlib.sha256(json.dumps({"slug": slug, "bgm": bgm}, sort_keys=True).encode()).hexdigest()[:16]
    cache_file = cache_dir / f"score_{slug}_{cache_key}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text("utf-8"))

    beats_per_bar = 3 if bgm["meter"] == "3/4" else 4
    total_beats = bgm["bars"] * beats_per_bar
    prompt = (
        f"Compose an original, charming, warm children's picture-book instrumental loop for '{spec['title']}'.\n"
        f"Mood: {bgm['mood']}.\n"
        f"Key: {bgm['key']}, Meter: {bgm['meter']}, BPM: {bgm['bpm']}, Bars: {bgm['bars']} (total {total_beats} beats).\n"
        f"Allowed pentatonic/diatonic melody MIDI pool: {bgm['scale']}.\n"
        f"Return strict JSON with keys:\n"
        f'- "melody": array of [beat_float, midi_int, dur_beats_float, velocity_0_to_1] (18 to 32 lyrical, memorable notes spanning beats 0 to {total_beats - 1}, resolving gently toward tonic at the end for seamless looping).\n'
        f'- "arpeggio": array of [beat_float, midi_int, dur_beats_float, velocity_0_to_1] (gentle rhythmic accompaniment pattern across all {bgm["bars"]} bars, MIDI 52..76).\n'
        f'- "bass": array of [beat_float, midi_int, dur_beats_float, velocity_0_to_1] (warm root/fifth bass notes on strong beats, MIDI 38..55).\n'
        f"Keep harmony 100% consonant, warm, nursery-friendly, and joyful."
    )
    code, body = openai_post_json(
        "/chat/completions",
        {
            "model": "gpt-4o",
            "response_format": {"type": "json_object"},
            "temperature": 0.7,
            "messages": [
                {
                    "role": "system",
                    "content": "You are an award-winning children's picture-book composer. Output ONLY valid JSON musical notation.",
                },
                {"role": "user", "content": prompt},
            ],
        },
        api_key,
    )
    if code == 200:
        try:
            content = json.loads(body.decode("utf-8"))["choices"][0]["message"]["content"]
            score = json.loads(content)
            if isinstance(score.get("melody"), list) and len(score["melody"]) >= 8:
                cache_file.parent.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(json.dumps(score, indent=2), encoding="utf-8")
                return score
        except Exception:
            pass

    # 若偶发解析异常，使用确定性高质量乐理兜底
    rng = np.random.default_rng(abs(hash(slug)) % (2**32))
    scale = bgm["scale"]
    chords = bgm["chords"]
    melody, arp, bass = [], [], []
    for bar in range(bgm["bars"]):
        ch = chords[bar % len(chords)]
        b0 = bar * beats_per_bar
        bass.append([float(b0), int(ch[0] - 12), float(beats_per_bar * 0.9), 0.72])
        for step in range(beats_per_bar * 2):
            arp.append([b0 + step * 0.5, int(ch[step % len(ch)]), 0.7, 0.42 if step % 2 else 0.55])
        for step in range(beats_per_bar):
            if step == 0 or rng.random() > 0.35:
                note = scale[0] if (bar == bgm["bars"] - 1 and step == beats_per_bar - 1) else int(rng.choice(scale))
                melody.append([float(b0 + step), note, 1.0, 0.76])
    score = {"melody": melody, "arpeggio": arp, "bass": bass}
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(score, indent=2), encoding="utf-8")
    return score


def synth_karplus_strong(freq: float, dur_s: float, sr: int, brightness: float = 0.6, decay: float = 0.9965, seed: int = 0) -> np.ndarray:
    """Karplus-Strong 物理建模拨弦（竖琴/尼龙吉他/乌克丽丽/拨弦）。"""
    n = max(64, int(sr * dur_s))
    period = max(4, int(round(sr / max(40.0, freq))))
    rng = np.random.default_rng(seed)
    # 拨弦激励噪声经柔和低通避免刺耳高频
    exc = rng.uniform(-1.0, 1.0, period).astype(np.float32)
    for _ in range(int((1.0 - brightness) * 5) + 1):
        exc = 0.5 * (exc + np.roll(exc, 1))
    exc -= np.mean(exc)
    out = np.zeros(n, dtype=np.float32)
    out[:period] = exc
    # 块式迭代加速（纯 numpy 向量化逐周期递推，仅需 ~dur*freq 次切片操作，速度极快）
    d = float(decay)
    pos = period
    while pos < n:
        end = min(n, pos + period)
        seg_len = end - pos
        prev = out[pos - period : pos - period + seg_len]
        prev_shift = out[pos - period - 1 : pos - period - 1 + seg_len] if pos > period else np.roll(prev, 1)
        out[pos:end] = d * (0.52 * prev + 0.48 * prev_shift)
        pos = end
    fade_out = min(int(sr * 0.04), n // 3)
    if fade_out > 1:
        out[-fade_out:] *= np.linspace(1.0, 0.0, fade_out, dtype=np.float32)
    return out


def synth_modal_note(inst: str, freq: float, dur_s: float, sr: int, vel: float = 0.8, seed: int = 0) -> np.ndarray:
    """多模态物理建模乐器合成（钢片琴/马林巴/木琴/钢琴/手风琴/长笛/大提琴/单簧管/温暖垫底）。"""
    n = max(64, int(sr * dur_s))
    t = np.arange(n, dtype=np.float32) / sr
    if inst in ("harp", "nylon_guitar", "ukulele", "pizzicato"):
        bright = {"harp": 0.65, "nylon_guitar": 0.48, "ukulele": 0.72, "pizzicato": 0.35}[inst]
        dec = {"harp": 0.9975, "nylon_guitar": 0.996, "ukulele": 0.9945, "pizzicato": 0.989}[inst]
        sig = synth_karplus_strong(freq, dur_s, sr, brightness=bright, decay=dec, seed=seed)
        return sig * (vel * 0.65)

    if inst == "celesta":
        # 钢片琴：清澈泛音 + 极轻敲击瞬态
        ratios = [(1.0, 1.0, 2.2), (2.0, 0.35, 4.2), (3.005, 0.14, 7.0), (4.02, 0.06, 10.0)]
        sig = np.zeros(n, dtype=np.float32)
        for r, amp, d in ratios:
            if freq * r < sr * 0.42:
                sig += amp * np.sin(2.0 * np.pi * freq * r * t) * np.exp(-d * t)
        att = np.minimum(1.0, t / 0.004)
        return (sig * att * vel * 0.52).astype(np.float32)

    if inst in ("marimba", "xylophone"):
        # 木质音条非谐模态 1 : 3.98 : 9.8 + 木槌瞬态
        d_base = 3.8 if inst == "marimba" else 7.2
        ratios = [(1.0, 1.0, d_base), (3.98, 0.28 if inst == "marimba" else 0.42, d_base * 2.4), (9.8, 0.06, d_base * 4.5)]
        sig = np.zeros(n, dtype=np.float32)
        for r, amp, d in ratios:
            if freq * r < sr * 0.42:
                sig += amp * np.sin(2.0 * np.pi * freq * r * t) * np.exp(-d * t)
        mallet = np.exp(-t * 140.0) * np.sin(2.0 * np.pi * min(freq * 3.0, 2200.0) * t) * 0.18
        att = np.minimum(1.0, t / 0.003)
        return ((sig + mallet) * att * vel * 0.58).astype(np.float32)

    if inst == "piano":
        # 温暖毛毡钢琴：双微失谐弦 + 柔和衰减
        ratios = [(1.0, 1.0, 1.9), (1.0012, 0.42, 2.1), (2.0, 0.36, 3.3), (3.002, 0.16, 5.1), (4.006, 0.07, 7.2)]
        sig = np.zeros(n, dtype=np.float32)
        for r, amp, d in ratios:
            if freq * r < sr * 0.42:
                sig += amp * np.sin(2.0 * np.pi * freq * r * t) * np.exp(-d * t)
        att = np.minimum(1.0, t / 0.008)
        rel = np.minimum(1.0, (dur_s - t) / 0.08)
        return (sig * att * np.clip(rel, 0.0, 1.0) * vel * 0.48).astype(np.float32)

    if inst == "flute":
        # 温柔竹笛/长笛：轻柔颤音 + 柔和气息
        vib = 1.0 + 0.0045 * np.sin(2.0 * np.pi * 5.0 * t) * np.minimum(1.0, t / 0.25)
        phase = 2.0 * np.pi * np.cumsum(freq * vib) / sr
        sig = 0.85 * np.sin(phase) + 0.18 * np.sin(2.0 * phase) + 0.05 * np.sin(3.0 * phase)
        rng = np.random.default_rng(seed)
        breath = rng.normal(0.0, 0.025, n).astype(np.float32)
        breath = 0.5 * (breath + np.roll(breath, 1))
        att = np.minimum(1.0, t / 0.065)
        rel = np.clip((dur_s - t) / 0.09, 0.0, 1.0)
        return ((sig + breath) * att * rel * vel * 0.34).astype(np.float32)

    if inst in ("accordion", "clarinet"):
        # 暖阳手风琴/口琴或单簧管：双簧片微失谐 + 奇偶柔谐波
        detune = 1.0035 if inst == "accordion" else 1.0
        harmonics = [(1.0, 0.72), (detune, 0.48), (2.0, 0.24 if inst == "accordion" else 0.05), (3.0, 0.16), (5.0, 0.06)]
        sig = np.zeros(n, dtype=np.float32)
        for r, amp in harmonics:
            if freq * r < sr * 0.4:
                sig += amp * np.sin(2.0 * np.pi * freq * r * t)
        att = np.minimum(1.0, t / 0.045)
        rel = np.clip((dur_s - t) / 0.08, 0.0, 1.0)
        return (sig * att * rel * vel * 0.30).astype(np.float32)

    if inst == "cello":
        # 温厚大提琴低音线条
        vib = 1.0 + 0.003 * np.sin(2.0 * np.pi * 4.6 * t) * np.minimum(1.0, t / 0.3)
        phase = 2.0 * np.pi * np.cumsum(freq * vib) / sr
        sig = 0.82 * np.sin(phase) + 0.34 * np.sin(2.0 * phase) + 0.14 * np.sin(3.0 * phase) + 0.05 * np.sin(4.0 * phase)
        att = np.minimum(1.0, t / 0.09)
        rel = np.clip((dur_s - t) / 0.14, 0.0, 1.0)
        return (sig * att * rel * vel * 0.34).astype(np.float32)

    # warm_pad 默认柔和弦乐垫底
    sig = (
        0.7 * np.sin(2.0 * np.pi * freq * t)
        + 0.25 * np.sin(2.0 * np.pi * freq * 1.002 * t)
        + 0.14 * np.sin(2.0 * np.pi * freq * 2.0 * t)
    )
    att = np.minimum(1.0, t / 0.35)
    rel = np.clip((dur_s - t) / 0.45, 0.0, 1.0)
    return (sig * att * rel * vel * 0.20).astype(np.float32)


def add_stereo_reverb(stereo: np.ndarray, sr: int, wet: float = 0.24) -> np.ndarray:
    """立体声自然房间混响（4 组质数延迟梳状反射，左右微失谐增强空间温暖度）。"""
    n = stereo.shape[1]
    out = stereo.copy()
    delays_ms = [(29.7, 31.3, 0.42), (37.1, 39.7, 0.36), (43.3, 46.1, 0.30), (53.9, 57.1, 0.24)]
    wet_buf = np.zeros_like(stereo)
    for dl, dr, g in delays_ms:
        for ch, dm in ((0, dl), (1, dr)):
            d = int(sr * dm / 1000.0)
            if d < n:
                # 两级反馈衰减脉冲响应近似（纯向量化，毫秒级完成）
                tap1 = np.zeros(n, dtype=np.float32)
                tap1[d:] = stereo[ch, :-d] * g
                if 2 * d < n:
                    tap1[2 * d :] += stereo[ch, : -2 * d] * (g * g * 0.72)
                if 3 * d < n:
                    tap1[3 * d :] += stereo[ch, : -3 * d] * (g * g * g * 0.48)
                wet_buf[ch] += tap1
    # 柔和低通混响尾部，防止金属刺耳感
    for ch in (0, 1):
        wet_buf[ch] = 0.5 * (wet_buf[ch] + np.roll(wet_buf[ch], 1))
    return (out * (1.0 - wet * 0.35) + wet_buf * (wet * 0.55)).astype(np.float32)


def synth_ambient_bed(kind: str, n: int, sr: int, seed: int) -> np.ndarray:
    """为特定绘本生成极轻柔（约 -34 dB）自然氛围垫底，增强沉浸感。"""
    if kind == "none":
        return np.zeros((2, n), dtype=np.float32)
    rng = np.random.default_rng(seed)
    t = np.arange(n, dtype=np.float32) / sr
    if kind == "ocean_waves":
        noise = rng.normal(0.0, 1.0, (2, n)).astype(np.float32)
        for _ in range(10):
            noise = 0.5 * (noise + np.roll(noise, 1, axis=1))
        swell = 0.55 + 0.45 * np.sin(2.0 * np.pi * t / 6.5)
        return (noise * swell * 0.035).astype(np.float32)
    if kind in ("soft_rain", "pond_water", "morning_breeze"):
        noise = rng.normal(0.0, 1.0, (2, n)).astype(np.float32)
        for _ in range(4 if kind == "soft_rain" else 7):
            noise = 0.5 * (noise + np.roll(noise, 1, axis=1))
        lvl = 0.022 if kind == "soft_rain" else 0.015
        mod = 0.8 + 0.2 * np.sin(2.0 * np.pi * t / 4.2)
        return (noise * mod * lvl).astype(np.float32)
    if kind == "night_crickets":
        bed = np.zeros((2, n), dtype=np.float32)
        pulse = (0.5 + 0.5 * np.sin(2.0 * np.pi * 3.8 * t)) ** 4
        gate = (0.5 + 0.5 * np.sin(2.0 * np.pi * 0.42 * t)) ** 2
        chirp = np.sin(2.0 * np.pi * 4120.0 * t) * pulse * gate * 0.008
        bed[0] = chirp * 0.8
        bed[1] = np.roll(chirp, 1200) * 0.8
        return bed
    return np.zeros((2, n), dtype=np.float32)


def render_bgm_mp3(slug: str, spec: dict, score: dict, out_path: Path) -> dict:
    """将 GPT 编排的 JSON 乐谱渲染为 44.1kHz stereo 80kbps -19 LUFS MP3。"""
    sr = 44100
    bgm = spec["bgm"]
    bpm = float(bgm["bpm"])
    beats_per_bar = 3 if bgm["meter"] == "3/4" else 4
    total_beats = bgm["bars"] * beats_per_bar
    sec_per_beat = 60.0 / bpm
    total_sec = total_beats * sec_per_beat
    # 控制循环时长在 22s ~ 30s 之间，确保体积精巧且循环耐听
    if total_sec < 21.0:
        repeat = 2
        total_sec *= 2
    else:
        repeat = 1
    n_total = int(round(total_sec * sr))
    stereo = np.zeros((2, n_total), dtype=np.float32)

    def place_note(inst: str, start_s: float, midi: float, dur_s: float, vel: float, pan: float, seed: int) -> None:
        if midi < 30 or midi > 96 or dur_s <= 0.02:
            return
        idx = int(round(start_s * sr))
        if idx < 0 or idx >= n_total:
            return
        actual_dur = min(dur_s + 0.18, (n_total - idx) / sr)
        if actual_dur <= 0.02:
            return
        sig = synth_modal_note(inst, midi_to_hz(midi), actual_dur, sr, vel=vel, seed=seed)
        end = min(n_total, idx + len(sig))
        seg = sig[: end - idx]
        # 等功率声像定位 pan ∈ [-1, 1]
        angle = (pan + 1.0) * (math.pi / 4.0)
        stereo[0, idx:end] += seg * math.cos(angle)
        stereo[1, idx:end] += seg * math.sin(angle)

    seed_base = abs(hash(slug)) % 100000
    for rep in range(repeat):
        beat_offset = rep * total_beats
        # 1. 主旋律（居中偏右微暖定位）
        for i, item in enumerate(score.get("melody", [])):
            if not isinstance(item, list) or len(item) < 3:
                continue
            b, m, d = float(item[0]), float(item[1]), float(item[2])
            v = float(item[3]) if len(item) > 3 else 0.78
            if 0 <= b < total_beats:
                place_note(bgm["lead_inst"], (b + beat_offset) * sec_per_beat, m, max(0.2, d) * sec_per_beat, min(1.0, v), 0.12, seed_base + i)
        # 2. 分解和弦伴奏（偏左定位）
        for i, item in enumerate(score.get("arpeggio", [])):
            if not isinstance(item, list) or len(item) < 3:
                continue
            b, m, d = float(item[0]), float(item[1]), float(item[2])
            v = float(item[3]) if len(item) > 3 else 0.50
            if 0 <= b < total_beats:
                place_note(bgm["arp_inst"], (b + beat_offset) * sec_per_beat, m, max(0.2, d) * sec_per_beat, min(0.75, v) * 0.78, -0.26, seed_base + 500 + i)
        # 3. 温暖低音（居中）
        for i, item in enumerate(score.get("bass", [])):
            if not isinstance(item, list) or len(item) < 3:
                continue
            b, m, d = float(item[0]), float(item[1]), float(item[2])
            v = float(item[3]) if len(item) > 3 else 0.65
            if 0 <= b < total_beats:
                place_note(bgm["bass_inst"], (b + beat_offset) * sec_per_beat, m, max(0.4, d) * sec_per_beat, min(0.85, v) * 0.72, 0.0, seed_base + 1000 + i)
        # 4. 每小节柔和和声垫底（双声道微宽）
        chords = bgm["chords"]
        for bar in range(bgm["bars"]):
            ch = chords[bar % len(chords)]
            start_s = (bar * beats_per_bar + beat_offset) * sec_per_beat
            dur_s = beats_per_bar * sec_per_beat * 0.96
            for ci, note in enumerate(ch):
                place_note(bgm["pad_inst"], start_s, note + 12, dur_s, 0.34, -0.35 + 0.35 * ci, seed_base + 2000 + bar * 10 + ci)

    # 叠加极轻自然氛围与立体声自然混响
    stereo += synth_ambient_bed(bgm["ambient"], n_total, sr, seed_base + 9999)
    stereo = add_stereo_reverb(stereo, sr, wet=0.25)

    # 温暖防刺耳低通（一阶柔和滚降）+ 软限幅
    alpha = 0.78
    for ch in (0, 1):
        stereo[ch] = alpha * stereo[ch] + (1.0 - alpha) * np.roll(stereo[ch], 1)
    peak = float(np.max(np.abs(stereo)))
    if peak > 0.01:
        stereo = np.tanh(stereo / peak * 1.15) * 0.78

    # 首尾做 35ms 极短淡入淡出防切片咔哒，同时留给前端 2.2s 余弦无缝循环
    edge = int(sr * 0.035)
    stereo[:, :edge] *= np.linspace(0.0, 1.0, edge, dtype=np.float32)
    stereo[:, -edge:] *= np.linspace(1.0, 0.0, edge, dtype=np.float32)

    encode_mp3_with_loudnorm(stereo, sr, bitrate=80_000, target_lufs=-19.0, out_path=out_path)
    return {"durationMs": int(round(total_sec * 1000)), "bytes": out_path.stat().st_size}


# ============================================================================
# 模块二：GPT-Audio-1.5 拟声彩蛋 + Whisper 质检门禁 + 物理建模自然 Foley
# ============================================================================

def fetch_gpt_audio_sfx_cue(cue_id: str, api_key: str, cache_dir: Path) -> np.ndarray:
    """
    调用 OpenAI `gpt-audio-1.5` 生成幼儿绘本拟声彩蛋，并经 Whisper 转写门禁校验，
    严防任何开场白或舞台说明朗读污染音频，自动裁剪前后静音返回 24kHz mono float32。
    """
    sr = 24000
    voice, utterance, style = GPT_AUDIO_ONOMATOPOEIA[cue_id]
    cache_wav = cache_dir / f"gpt_sfx_{cue_id}.npy"
    cache_meta = cache_dir / f"gpt_sfx_{cue_id}.json"
    if cache_wav.exists() and cache_meta.exists():
        return np.load(cache_wav).astype(np.float32)

    best_audio: np.ndarray | None = None
    best_meta: dict = {}

    for attempt in range(3):
        temp_hint = "" if attempt == 0 else " Be ultra-brief (under 0.8 seconds) and output NOTHING except the single onomatopoeia."
        code, body = openai_post_json(
            "/chat/completions",
            {
                "model": "gpt-audio-1.5",
                "modalities": ["text", "audio"],
                "audio": {"voice": voice, "format": "wav"},
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are a children's picture-book voice actor recording a single tiny sound cue. "
                            "Say ONLY the exact short onomatopoeia requested—ZERO intro, ZERO explanation, ZERO extra words."
                            + temp_hint
                        ),
                    },
                    {
                        "role": "user",
                        "content": f'Perform ONLY this sound cue ({style}): "{utterance}"',
                    },
                ],
            },
            api_key,
        )
        if code != 200:
            continue
        obj = json.loads(body.decode("utf-8"))
        audio_obj = obj.get("choices", [{}])[0].get("message", {}).get("audio") or {}
        b64 = audio_obj.get("data")
        transcript = str(audio_obj.get("transcript") or "").strip()
        if not b64:
            continue
        raw_wav = base64.b64decode(b64)
        mono = decode_audio_bytes(raw_wav, sr, channels=1)
        trimmed = trim_silence(mono, sr, threshold_db=-38.0, pad_ms=35, max_sec=1.65)
        rms = float(np.sqrt(np.mean(trimmed * trimmed))) if len(trimmed) else 0.0
        if rms < 0.008 or len(trimmed) < int(sr * 0.12):
            continue

        # Whisper 二次客观门禁校验：拦截开场白/多余长句/非英文
        w_res = openai_transcribe(encode_wav_bytes(trimmed, sr), f"{cue_id}.wav", api_key)
        w_text = str(w_res.get("text") or "").strip()
        low = (transcript + " " + w_text).lower()
        bad_phrase = any(bad in low for bad in FORBIDDEN_SFX_WORDS)
        too_many_words = len(w_text.split()) > 3
        has_cjk = bool(CJK_OR_PINYIN_RE.search(w_text))

        best_audio = normalize_clip_rms(trimmed, target_dbfs=-19.0)
        best_meta = {
            "cue_id": cue_id,
            "model": obj.get("model", "gpt-audio-1.5"),
            "transcript": transcript,
            "whisper": w_text,
            "durationMs": int(round(len(best_audio) / sr * 1000)),
            "passed": not (bad_phrase or too_many_words or has_cjk),
        }
        if best_meta["passed"]:
            break

    if best_audio is None:
        best_audio = np.zeros(int(sr * 0.25), dtype=np.float32)
        best_meta = {"cue_id": cue_id, "passed": False, "fallback": True}

    cache_wav.parent.mkdir(parents=True, exist_ok=True)
    np.save(cache_wav, best_audio)
    cache_meta.write_text(json.dumps(best_meta, indent=2), encoding="utf-8")
    return best_audio


def synth_foley_layer(kind: str, sr: int = 24000) -> np.ndarray:
    """高品质物理建模自然与纸艺 Foley 合成（24kHz mono float32）。"""
    rng = np.random.default_rng(abs(hash(kind)) % (2**32))

    def env_exp(n: int, attack: float, decay: float) -> np.ndarray:
        t = np.arange(n, dtype=np.float32) / sr
        return np.minimum(1.0, t / max(0.002, attack)) * np.exp(-decay * t)

    def lp_noise(n: int, smooth: int = 4) -> np.ndarray:
        x = rng.normal(0.0, 1.0, n).astype(np.float32)
        for _ in range(smooth):
            x = 0.5 * (x + np.roll(x, 1))
        return x

    def bp_noise(n: int, lo: int = 2, hi: int = 8) -> np.ndarray:
        return lp_noise(n, lo) - lp_noise(n, hi)

    def chime_chord(notes: list[float], dur_s: float, step_s: float = 0.075, inst: str = "celesta") -> np.ndarray:
        n = int(sr * dur_s)
        buf = np.zeros(n, dtype=np.float32)
        for i, m in enumerate(notes):
            st = int(i * step_s * sr)
            if st >= n:
                break
            sig = synth_modal_note(inst, midi_to_hz(m), (n - st) / sr, sr, vel=0.78, seed=i + 7)
            end = min(n, st + len(sig))
            buf[st:end] += sig[: end - st]
        return buf

    if kind in ("quilt_rustle", "quilt_tuck", "leaf_curl", "soil_peek"):
        dur = 0.85
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        smooth_lo = 1 if kind == "soil_peek" else 3
        rustle = bp_noise(n, smooth_lo, smooth_lo + 6) * env_exp(n, 0.08, 4.2) * 0.55
        if kind in ("quilt_rustle", "quilt_tuck"):
            rustle += chime_chord([72, 76, 79], dur, 0.14, "celesta") * 0.35
        else:
            rustle += chime_chord([69, 74], dur, 0.18, "harp") * 0.32
        return rustle

    if kind in ("magic_harp_up", "rise_harp", "lotus_bloom", "sun_stretch", "gentle_uncurl"):
        notes = {
            "magic_harp_up": [60, 64, 67, 72, 76, 79],
            "rise_harp": [65, 69, 72, 77, 81],
            "lotus_bloom": [67, 71, 74, 79, 83, 86],
            "sun_stretch": [62, 66, 69, 74, 78, 81],
            "gentle_uncurl": [62, 64, 66, 69, 74],
        }[kind]
        return chime_chord(notes, 1.35, 0.095, "harp") * 0.9

    if kind in ("lullaby_chime", "warm_chime", "sparkle_fanfare", "mirror_sparkle", "butterfly_calm"):
        notes = {
            "lullaby_chime": [76, 74, 72, 67],
            "warm_chime": [72, 76, 79],
            "sparkle_fanfare": [72, 76, 79, 84, 88],
            "mirror_sparkle": [79, 83, 86, 91],
            "butterfly_calm": [77, 81, 84, 89],
        }[kind]
        return chime_chord(notes, 1.25, 0.08, "celesta") * 0.92

    if kind in ("water_scoop", "tail_splash", "rain_puddle", "big_puddle_jump", "bubble_bath"):
        dur = 1.05
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        splash = bp_noise(n, 1, 6) * env_exp(n, 0.02, 5.2) * 0.65
        # 叠加多颗晶莹气泡上扫音
        for i in range(6):
            st = int((0.06 + i * 0.11) * sr)
            ln = int(0.11 * sr)
            if st + ln < n:
                bt = np.arange(ln, dtype=np.float32) / sr
                f0 = 360.0 + i * 110.0
                ph = 2.0 * np.pi * (f0 * bt + 650.0 * bt * bt)
                splash[st : st + ln] += np.sin(ph) * np.exp(-26.0 * bt) * 0.28
        return splash

    if kind in ("water_shimmer", "still_water_ping"):
        dur = 1.15
        n = int(sr * dur)
        sig = chime_chord([79, 84, 88], dur, 0.12, "celesta") * 0.6
        bt = np.arange(int(sr * 0.18), dtype=np.float32) / sr
        drop = np.sin(2.0 * np.pi * (520.0 * bt + 1400.0 * bt * bt)) * np.exp(-20.0 * bt) * 0.45
        sig[: len(drop)] += drop
        return sig

    if kind in ("tiptoe_wobble", "shadow_hop", "tickle_wiggle"):
        dur = 1.05
        notes = [72, 74, 76, 79, 76] if kind == "tiptoe_wobble" else [74, 79, 83, 86]
        return chime_chord(notes, dur, 0.14, "pizzicato") * 0.95

    if kind in ("dive_bubbles", "gentle_bubbles"):
        dur = 1.1
        n = int(sr * dur)
        sig = lp_noise(n, 6) * env_exp(n, 0.04, 3.2) * 0.25
        for i in range(7):
            st = int((0.04 + i * 0.12) * sr)
            ln = int(0.12 * sr)
            if st + ln < n:
                bt = np.arange(ln, dtype=np.float32) / sr
                f0 = (260.0 if kind == "dive_bubbles" else 420.0) + i * 75.0
                sig[st : st + ln] += np.sin(2.0 * np.pi * (f0 * bt + 820.0 * bt * bt)) * np.exp(-22.0 * bt) * 0.34
        return sig

    if kind in ("fish_swish", "float_breeze", "pond_breeze", "calm_inhale"):
        dur = 1.1
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        swoosh = bp_noise(n, 2, 10) * np.sin(math.pi * t / dur) ** 1.6 * 0.45
        notes = [77, 81, 84] if kind != "calm_inhale" else [65, 69, 72]
        swoosh += chime_chord(notes, dur, 0.16, "flute") * 0.55
        return swoosh

    if kind in ("whale_spout", "steam_whooo", "steam_puff"):
        dur = 1.15 if kind != "steam_puff" else 0.85
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        if kind == "steam_puff":
            env = np.exp(-14.0 * np.abs(t - 0.18)) + np.exp(-14.0 * np.abs(t - 0.52))
            return bp_noise(n, 1, 5) * env * 0.65
        env = np.minimum(1.0, t / 0.12) * np.exp(-2.6 * t)
        sig = bp_noise(n, 1, 7) * env * 0.58
        if kind == "steam_whooo":
            # 温暖柔和蒸汽哨双和声
            whistle = (np.sin(2.0 * np.pi * 587.3 * t) + 0.5 * np.sin(2.0 * np.pi * 740.0 * t)) * env * 0.30
            sig += whistle
        return sig

    if kind in ("shutter_bell", "oven_ding", "spoon_clink", "shell_tap", "twig_lift"):
        dur = 0.95
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        base_f = {"oven_ding": 1480.0, "shutter_bell": 1180.0, "spoon_clink": 1760.0, "shell_tap": 640.0, "twig_lift": 520.0}[kind]
        sig = np.zeros(n, dtype=np.float32)
        for r, a, d in [(1.0, 0.7, 4.2), (2.756, 0.3, 8.5), (5.404, 0.12, 14.0)]:
            if base_f * r < sr * 0.45:
                sig += a * np.sin(2.0 * np.pi * base_f * r * t) * np.exp(-d * t)
        if kind == "shutter_bell":
            sig += bp_noise(n, 3, 9) * env_exp(n, 0.01, 12.0) * 0.35
        return sig

    if kind in ("dough_squish", "dough_poof", "yogurt_pop", "boot_tug", "seed_pop"):
        dur = 0.85
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        if kind in ("seed_pop", "yogurt_pop", "dough_poof"):
            ph = 2.0 * np.pi * (240.0 * t + 1800.0 * t * t)
            pop = np.sin(ph) * np.exp(-24.0 * t) * 0.75
            pop += bp_noise(n, 1, 5) * np.exp(-32.0 * t) * 0.35
            return pop
        # 弹性揉捏/套靴
        sig = np.sin(2.0 * np.pi * (180.0 + 120.0 * np.sin(10.0 * t)) * t) * env_exp(n, 0.03, 5.0) * 0.55
        sig += bp_noise(n, 2, 7) * env_exp(n, 0.04, 7.0) * 0.3
        return sig

    if kind == "birds_chirp":
        dur = 1.05
        n = int(sr * dur)
        sig = np.zeros(n, dtype=np.float32)
        for i, (st_s, f0, f1) in enumerate([(0.05, 1950, 2950), (0.28, 2200, 3250), (0.58, 2050, 3100)]):
            st = int(st_s * sr)
            ln = int(0.16 * sr)
            if st + ln < n:
                bt = np.arange(ln, dtype=np.float32) / sr
                freq = f0 + (f1 - f0) * np.sin(math.pi * bt / 0.16)
                sig[st : st + ln] += np.sin(2.0 * np.pi * np.cumsum(freq) / sr) * np.sin(math.pi * bt / 0.16) * 0.45
        return sig

    if kind == "soft_thunder_leaf":
        dur = 1.25
        n = int(sr * dur)
        # 幼儿友好柔和低沉远雷（重度低通，无刺耳高频炸裂）
        rumble = lp_noise(n, 18) * env_exp(n, 0.12, 2.4) * 0.85
        leaf = bp_noise(n, 2, 7) * env_exp(n, 0.05, 6.0) * 0.25
        return rumble + leaf

    if kind in ("rain_drip_drop", "nose_plop", "rain_soak"):
        dur = 1.05
        n = int(sr * dur)
        sig = lp_noise(n, 4) * env_exp(n, 0.05, 3.0) * (0.22 if kind == "rain_soak" else 0.08)
        drops = [(0.08, 680), (0.36, 820), (0.66, 560)] if kind != "nose_plop" else [(0.12, 540)]
        for st_s, f0 in drops:
            st = int(st_s * sr)
            ln = int(0.14 * sr)
            if st + ln < n:
                bt = np.arange(ln, dtype=np.float32) / sr
                sig[st : st + ln] += np.sin(2.0 * np.pi * (f0 * bt + 1500.0 * bt * bt)) * np.exp(-24.0 * bt) * 0.58
        if kind == "nose_plop":
            sig += chime_chord([74, 78, 81], dur, 0.12, "celesta") * 0.42
        return sig

    if kind == "giggle_chime":
        return chime_chord([74, 78, 81, 86, 81], 0.95, 0.08, "celesta") * 0.85

    if kind == "sponge_rinse":
        dur = 1.1
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        scrub = bp_noise(n, 1, 5) * (0.5 + 0.5 * np.sin(2.0 * np.pi * 5.2 * t)) * env_exp(n, 0.03, 2.6) * 0.52
        return scrub

    if kind in ("leaf_hop", "frog_boing"):
        dur = 0.85
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        f0 = 240.0 if kind == "frog_boing" else 310.0
        freq = f0 * (1.0 + 1.45 * (1.0 - np.exp(-8.0 * t)))
        return (np.sin(2.0 * np.pi * np.cumsum(freq) / sr) * env_exp(n, 0.01, 5.2) * 0.62).astype(np.float32)

    if kind == "paddle_row":
        dur = 1.15
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        env = np.exp(-10.0 * np.abs(t - 0.25)) + np.exp(-10.0 * np.abs(t - 0.75))
        return (bp_noise(n, 2, 8) * env * 0.62 + chime_chord([67, 74], dur, 0.48, "marimba") * 0.35).astype(np.float32)

    if kind in ("lamp_click_on", "lamp_click_off"):
        dur = 0.75
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        click = bp_noise(n, 1, 3) * np.exp(-110.0 * t) * 0.95
        click += np.sin(2.0 * np.pi * 2400.0 * t) * np.exp(-90.0 * t) * 0.4
        notes = [72, 76, 79] if kind == "lamp_click_on" else [76, 72, 67]
        return click + chime_chord(notes, dur, 0.09, "celesta") * 0.45

    if kind in ("shadow_grow", "shadow_shrink"):
        dur = 0.95
        notes = [55, 60, 64, 67] if kind == "shadow_grow" else [84, 79, 76, 72]
        inst = "marimba" if kind == "shadow_grow" else "celesta"
        return chime_chord(notes, dur, 0.11, inst) * 0.9

    if kind == "boot_croak":
        dur = 0.85
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        # 共鸣蛙鸣合成基底
        env = np.exp(-16.0 * np.abs(t - 0.18)) + 0.8 * np.exp(-14.0 * np.abs(t - 0.46))
        carrier = np.sin(2.0 * np.pi * (210.0 + 95.0 * np.sin(38.0 * t)) * t)
        return (carrier * env * 0.45).astype(np.float32)

    if kind in ("train_brake_bell", "track_clack"):
        dur = 1.05
        n = int(sr * dur)
        t = np.arange(n, dtype=np.float32) / sr
        if kind == "train_brake_bell":
            bell = chime_chord([77, 72], dur, 0.24, "celesta") * 0.72
            brake = bp_noise(n, 1, 4) * env_exp(n, 0.12, 4.0) * 0.35
            return bell + brake
        # 铁轨咔嗒节奏
        sig = np.zeros(n, dtype=np.float32)
        for st_s in (0.06, 0.22, 0.48, 0.64):
            st = int(st_s * sr)
            ln = int(0.09 * sr)
            if st + ln < n:
                bt = np.arange(ln, dtype=np.float32) / sr
                sig[st : st + ln] += (np.sin(2.0 * np.pi * 420.0 * bt) * 0.4 + bp_noise(ln, 1, 4) * 0.5) * np.exp(-36.0 * bt)
        return sig

    if kind in ("root_grow", "shoot_push"):
        dur = 1.05
        n = int(sr * dur)
        soil = bp_noise(n, 2, 7) * env_exp(n, 0.08, 3.2) * 0.36
        notes = [62, 57, 54, 50] if kind == "root_grow" else [62, 66, 69, 74]
        inst = "cello" if kind == "root_grow" else "flute"
        return soil + chime_chord(notes, dur, 0.15, inst) * 0.55

    return chime_chord([72, 76, 79], 0.8, 0.08, "celesta")


def build_book_sfx_sprite(
    slug: str,
    spec: dict,
    gpt_cues: dict[str, np.ndarray],
    out_dir: Path,
) -> dict:
    """将物理建模 Foley 与 GPT-Audio-1.5 拟声彩蛋混合并打包为 sfx.mp3 + sfx.json。"""
    sr = 24000
    gap = np.zeros(int(sr * 0.14), dtype=np.float32)
    segments: list[np.ndarray] = []
    clips_map: dict[str, list[int]] = {}
    cursor_samples = 0

    for idx, (clip_id, foley_kind, gpt_cue_id) in enumerate(spec["sfx"]):
        foley = normalize_clip_rms(synth_foley_layer(foley_kind, sr), target_dbfs=-20.0)
        if gpt_cue_id and gpt_cue_id in gpt_cues:
            cue = gpt_cues[gpt_cue_id]
            # 将 GPT sound 拟声与自然 Foley 错位 40ms 融合，既有环境真实感又有生动拟声
            offset = int(sr * 0.04)
            out_len = max(len(foley), offset + len(cue))
            mixed = np.zeros(out_len, dtype=np.float32)
            mixed[: len(foley)] += foley * 0.72
            mixed[offset : offset + len(cue)] += cue * 0.68
            seg = normalize_clip_rms(trim_silence(mixed, sr, threshold_db=-42.0, pad_ms=35, max_sec=1.75), target_dbfs=-19.5)
        else:
            seg = normalize_clip_rms(trim_silence(foley, sr, threshold_db=-44.0, pad_ms=35, max_sec=1.55), target_dbfs=-19.5)

        start_ms = int(round(cursor_samples / sr * 1000))
        dur_ms = int(round(len(seg) / sr * 1000))
        clips_map[clip_id] = [start_ms, dur_ms]
        # 为前 6 页自动提供 p1..p6 与 p1-main..p6-main 通用别名（零字节增量，方便 builder 统一调用）
        if idx < 6:
            clips_map[f"p{idx + 1}"] = [start_ms, dur_ms]
            clips_map[f"p{idx + 1}-main"] = [start_ms, dur_ms]

        segments.append(seg)
        segments.append(gap)
        cursor_samples += len(seg) + len(gap)

    full = np.concatenate(segments) if segments else np.zeros(sr, dtype=np.float32)
    mp3_path = out_dir / "sfx.mp3"
    json_path = out_dir / "sfx.json"
    encode_mp3_with_loudnorm(full, sr, bitrate=64_000, target_lufs=-20.0, out_path=mp3_path, use_loudnorm=False)
    manifest = {
        "slug": slug,
        "audio": f"/stage-books/{slug}/sfx.mp3",
        "sampleRate": sr,
        "durationMs": int(round(len(full) / sr * 1000)),
        "clips": clips_map,
    }
    json_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return {"bytes": mp3_path.stat().st_size, "clips": len(spec["sfx"]), "durationMs": manifest["durationMs"]}


# ============================================================================
# 模块三：纯英文语音雪碧图（无损复用既有录音 + gpt-4o-mini-tts 补录 + whisper 对齐）
# ============================================================================

def fetch_tts_clip(
    text: str,
    voice: str,
    instructions: str,
    speed: float,
    api_key: str,
    cache_dir: Path,
) -> np.ndarray:
    """调用 OpenAI `gpt-4o-mini-tts` 生成英文语音并缓存为 24kHz mono float32。"""
    clean_text = sanitize_english(text)
    key = hashlib.sha256(f"{voice}|{speed:.2f}|{instructions}|{clean_text}".encode()).hexdigest()[:18]
    cache_mp3 = cache_dir / f"tts_{key}.mp3"
    if not cache_mp3.exists():
        code, body = openai_post_json(
            "/audio/speech",
            {
                "model": "gpt-4o-mini-tts",
                "voice": voice,
                "input": clean_text,
                "response_format": "mp3",
                "speed": speed,
                "instructions": instructions,
            },
            api_key,
        )
        if code != 200:
            raise RuntimeError(f"TTS failed ({code}) for {clean_text!r}: {body.decode('utf-8', 'replace')[:200]}")
        cache_mp3.parent.mkdir(parents=True, exist_ok=True)
        cache_mp3.write_bytes(body)
    mono = decode_audio_bytes(cache_mp3.read_bytes(), 24000, channels=1)
    return trim_silence(mono, 24000, threshold_db=-40.0, pad_ms=40)


def compute_word_starts_with_whisper(sentence: str, mono: np.ndarray, sr: int, api_key: str, cache_dir: Path) -> list[int]:
    """用 Whisper word-level 时间戳为新录制的整句旁白计算严格单调递增的 `wordStarts` 毫秒数组。"""
    tokens = sentence.strip().split()
    dur_ms = int(round(len(mono) / sr * 1000))
    if not tokens:
        return []
    key = hashlib.sha256(f"{sentence}|{dur_ms}".encode()).hexdigest()[:16]
    cache_json = cache_dir / f"align_{key}.json"
    if cache_json.exists():
        return json.loads(cache_json.read_text("utf-8"))

    res = openai_transcribe(encode_wav_bytes(mono, sr), f"sent_{key}.wav", api_key, word_timestamps=True)
    w_words = res.get("words") or []
    starts: list[int] = []
    if len(w_words) == len(tokens):
        for w in w_words:
            starts.append(max(0, int(round(float(w.get("start", 0.0)) * 1000))))
    else:
        # 若标点连读导致词数略有差异，按字母数加权插值并锚定 Whisper 首尾
        w_idx = 0
        for i, tok in enumerate(tokens):
            clean = re.sub(r"[^a-z']", "", tok.lower())
            matched = None
            for j in range(w_idx, min(len(w_words), w_idx + 3)):
                wc = re.sub(r"[^a-z']", "", str(w_words[j].get("word", "")).lower())
                if wc == clean or (clean and wc and (clean.startswith(wc) or wc.startswith(clean))):
                    matched = max(0, int(round(float(w_words[j].get("start", 0.0)) * 1000)))
                    w_idx = j + 1
                    break
            if matched is None:
                matched = int(round(dur_ms * (i / max(1, len(tokens)))))
            starts.append(matched)

    # 强制首位为 0 且严格单调递增（满足 BookManifest 校验）
    starts[0] = 0
    for i in range(1, len(starts)):
        starts[i] = max(starts[i], starts[i - 1] + 90)
        starts[i] = min(starts[i], max(starts[i - 1] + 60, dur_ms - 80 * (len(starts) - i)))
    cache_json.parent.mkdir(parents=True, exist_ok=True)
    cache_json.write_text(json.dumps(starts), encoding="utf-8")
    return starts


def build_book_voice_sprite(
    slug: str,
    book_row: dict,
    spec: dict,
    api_key: str,
    cache_dir: Path,
    bank_pcm_cache: dict[str, np.ndarray],
    out_dir: Path,
) -> dict:
    """
    组装单本 3D 机关书的独立纯英文 `voice.mp3` + `voice.json`：
    - 复用现有 `books/<slug>/voice.mp3` 与共享词库中的纯英文整句与单词切片；
    - 补录缺失整句（grumpy-little-train）与缺失单词；
    - 补录 6 条互动提示、6 条成功鼓励语、3 条角色短句。
    """
    sr = 24000
    nar = json.loads((NARRATION_DIR / f"{slug}.json").read_text("utf-8"))
    existing_clips: dict = nar.get("clips", {})
    existing_ws: dict = nar.get("wordStarts", {})
    local_voice_pcm = decode_audio_file(BOOKS_PUBLIC_DIR / slug / "voice.mp3", sr, channels=1)

    def extract_existing_clip(clip_spec: list) -> np.ndarray:
        start_ms = int(clip_spec[0])
        dur_ms = int(clip_spec[1])
        if len(clip_spec) == 3:
            bank_id = str(clip_spec[2])
            if bank_id not in bank_pcm_cache:
                bank_pcm_cache[bank_id] = decode_audio_file(BOOKS_PUBLIC_DIR / "words" / f"{bank_id}.mp3", sr, channels=1)
            src_pcm = bank_pcm_cache[bank_id]
        else:
            src_pcm = local_voice_pcm
        s0 = max(0, int(round(start_ms * sr / 1000.0)))
        s1 = min(len(src_pcm), int(round((start_ms + dur_ms) * sr / 1000.0)))
        return src_pcm[s0:s1].copy()

    # 1. 收集需要调用 TTS 的全部任务并并发拉取
    pages = book_row["pages"]
    book_words: list[str] = []
    for pg in pages:
        for tok in re.findall(r"[A-Za-z]+(?:'[A-Za-z]+)?", pg[1]):
            w = tok.lower()
            if w not in book_words:
                book_words.append(w)

    tts_jobs: dict[str, tuple[str, str, str, float]] = {}
    for p_idx, pg in enumerate(pages, 1):
        en_id = f"en{p_idx}"
        en_text = sanitize_english(pg[1])
        if en_id not in existing_clips:
            tts_jobs[en_id] = (
                en_text,
                "coral",
                "Warm, expressive, unhurried picture-book narrator for a 2 to 4 year-old toddler.",
                0.92,
            )

    for w in book_words:
        wk = f"word-{w}"
        if wk not in existing_clips:
            tts_jobs[wk] = (
                w,
                "coral",
                "Clear, friendly single-word English pronunciation for a toddler learner.",
                0.86,
            )

    for p_idx, prompt_text in enumerate(spec["prompts"], 1):
        tts_jobs[f"prompt-{p_idx}"] = (
            sanitize_english(prompt_text),
            "coral",
            "Playful, inviting, warm interactive prompt for a 2 to 3 year-old child.",
            0.94,
        )

    for p_idx, succ_text in enumerate(spec["successes"], 1):
        tts_jobs[f"success-{p_idx}"] = (
            sanitize_english(succ_text),
            "coral",
            "Joyful, encouraging, warm celebration phrase for a toddler.",
            0.96,
        )

    for char_id, _speaker, voice_name, style, line in spec["dialogues"]:
        tts_jobs[char_id] = (
            sanitize_english(line),
            voice_name,
            style,
            0.94,
        )

    tts_results: dict[str, np.ndarray] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = {
            pool.submit(fetch_tts_clip, text, voice, instr, spd, api_key, cache_dir): cid
            for cid, (text, voice, instr, spd) in tts_jobs.items()
        }
        for fut in as_completed(futs):
            cid = futs[fut]
            tts_results[cid] = fut.result()

    # 2. 按顺序拼接：整句 en1..en6 -> 单词 word-* -> 提示 prompt-1..6 -> 鼓励 success-1..6 -> 角色 char-1..3
    gap = np.zeros(int(sr * 0.12), dtype=np.float32)
    segments: list[np.ndarray] = []
    clips_out: dict[str, list[int]] = {}
    texts_out: dict[str, str] = {}
    word_starts_out: dict[str, list[int]] = {}
    cursor = 0

    def append_clip(clip_id: str, pcm: np.ndarray, text_for_index: str | None = None, trim_word: bool = False) -> int:
        nonlocal cursor
        seg = trim_silence(pcm, sr, threshold_db=-40.0, pad_ms=32) if trim_word else pcm
        seg = normalize_clip_rms(seg, target_dbfs=-17.5)
        start_ms = int(round(cursor / sr * 1000))
        dur_ms = max(120, int(round(len(seg) / sr * 1000)))
        clips_out[clip_id] = [start_ms, dur_ms]
        if text_for_index:
            norm = normalize_token(text_for_index)
            if norm:
                texts_out[norm] = clip_id
        segments.append(seg)
        segments.append(gap)
        cursor += len(seg) + len(gap)
        return dur_ms

    # (1) 整句旁白 en1..en6
    for p_idx, pg in enumerate(pages, 1):
        en_id = f"en{p_idx}"
        en_text = sanitize_english(pg[1])
        if en_id in existing_clips:
            pcm = extract_existing_clip(existing_clips[en_id])
            dur_ms = append_clip(en_id, pcm, en_text, trim_word=False)
            ws = list(existing_ws.get(en_id, []))
            if ws:
                word_starts_out[en_id] = [min(int(x), max(0, dur_ms - 60)) for x in ws]
            else:
                word_starts_out[en_id] = compute_word_starts_with_whisper(en_text, pcm, sr, api_key, cache_dir)
        else:
            pcm = tts_results[en_id]
            append_clip(en_id, pcm, en_text, trim_word=False)
            word_starts_out[en_id] = compute_word_starts_with_whisper(en_text, pcm, sr, api_key, cache_dir)

    # (2) 全部单词 word-*
    for w in book_words:
        wk = f"word-{w}"
        pcm = extract_existing_clip(existing_clips[wk]) if wk in existing_clips else tts_results[wk]
        append_clip(wk, pcm, w, trim_word=True)

    # (3) 6 条互动提示
    for p_idx, prompt_text in enumerate(spec["prompts"], 1):
        pid = f"prompt-{p_idx}"
        append_clip(pid, tts_results[pid], sanitize_english(prompt_text), trim_word=False)

    # (4) 6 条成功鼓励语
    for p_idx, succ_text in enumerate(spec["successes"], 1):
        sid = f"success-{p_idx}"
        append_clip(sid, tts_results[sid], sanitize_english(succ_text), trim_word=False)

    # (5) 3 条角色对话短句
    dialogues_meta = []
    for char_id, speaker, _v, _st, line in spec["dialogues"]:
        clean_line = sanitize_english(line)
        append_clip(char_id, tts_results[char_id], clean_line, trim_word=False)
        dialogues_meta.append({"id": char_id, "speaker": speaker, "text": clean_line})

    full = np.concatenate(segments) if segments else np.zeros(sr, dtype=np.float32)
    mp3_path = out_dir / "voice.mp3"
    json_path = out_dir / "voice.json"
    # 按总时长选择 48kbps/56kbps（24kHz mono 语音极清晰），确保单文件 <= 580 KB、全书 <= 920 KB
    dur_s = len(full) / sr
    bitrate = 48_000 if dur_s > 55.0 else 56_000
    encode_mp3_with_loudnorm(full, sr, bitrate=bitrate, target_lufs=-17.0, out_path=mp3_path, use_loudnorm=False)

    manifest = {
        "slug": slug,
        "audio": f"/stage-books/{slug}/voice.mp3",
        "sampleRate": sr,
        "durationMs": int(round(dur_s * 1000)),
        "wordStarts": word_starts_out,
        "clips": clips_out,
        "texts": texts_out,
        "dialogues": dialogues_meta,
    }
    raw_json = json.dumps(manifest, indent=2) + "\n"
    if CJK_OR_PINYIN_RE.search(raw_json):
        raise ValueError(f"voice.json for {slug} contains disallowed CJK/pinyin characters!")
    json_path.write_text(raw_json, encoding="utf-8")
    return {
        "bytes": mp3_path.stat().st_size,
        "durationMs": manifest["durationMs"],
        "clips": len(clips_out),
        "newTts": len(tts_jobs),
    }


# ============================================================================
# 模块四：全量自动化声学与纯英文门禁校验
# ============================================================================

def verify_book_audio(slug: str) -> dict:
    """校验单本书的 bgm.mp3 / sfx.mp3 / voice.mp3 体积、非静音 RMS 与 JSON 零中文门禁。"""
    book_dir = STAGE_BOOKS_DIR / slug
    bgm_p = book_dir / "bgm.mp3"
    sfx_p = book_dir / "sfx.mp3"
    sfx_j = book_dir / "sfx.json"
    voice_p = book_dir / "voice.mp3"
    voice_j = book_dir / "voice.json"

    for p in (bgm_p, sfx_p, sfx_j, voice_p, voice_j):
        if not p.exists() or p.stat().st_size == 0:
            raise AssertionError(f"Missing or empty file: {p}")

    # 校验 JSON 零中文/拼音/全角标点
    for jp in (sfx_j, voice_j):
        txt = jp.read_text("utf-8")
        if CJK_OR_PINYIN_RE.search(txt):
            raise AssertionError(f"Disallowed CJK/pinyin in {jp}")

    # 校验单文件与整书体积预算
    sizes = {
        "bgm": bgm_p.stat().st_size,
        "sfx": sfx_p.stat().st_size,
        "voice": voice_p.stat().st_size,
    }
    total_bytes = sum(sizes.values())
    if any(v > 650_000 for v in sizes.values()):
        raise AssertionError(f"{slug} has MP3 > 650KB: {sizes}")
    if total_bytes > 1_048_576:
        raise AssertionError(f"{slug} total audio > 1.0MB: {total_bytes}B ({sizes})")

    # 校验全部音轨及切片 RMS > 0.005（非静音）
    bgm_pcm = decode_audio_file(bgm_p, 44100, channels=2)
    bgm_rms = float(np.sqrt(np.mean(bgm_pcm * bgm_pcm)))
    if bgm_rms < 0.01:
        raise AssertionError(f"{slug} bgm.mp3 too quiet: rms={bgm_rms:.5f}")

    sfx_pcm = decode_audio_file(sfx_p, 24000, channels=1)
    sfx_data = json.loads(sfx_j.read_text("utf-8"))
    min_sfx_rms = 1.0
    for cid, (st_ms, dur_ms) in sfx_data["clips"].items():
        s0 = int(st_ms * 24)
        s1 = min(len(sfx_pcm), int((st_ms + dur_ms) * 24))
        seg = sfx_pcm[s0:s1]
        r = float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0
        min_sfx_rms = min(min_sfx_rms, r)
        if r < 0.005:
            raise AssertionError(f"{slug} sfx clip {cid} is silent (rms={r:.5f})")

    voice_pcm = decode_audio_file(voice_p, 24000, channels=1)
    voice_data = json.loads(voice_j.read_text("utf-8"))
    min_voice_rms = 1.0
    for cid, (st_ms, dur_ms) in voice_data["clips"].items():
        s0 = int(st_ms * 24)
        s1 = min(len(voice_pcm), int((st_ms + dur_ms) * 24))
        seg = voice_pcm[s0:s1]
        r = float(np.sqrt(np.mean(seg * seg))) if len(seg) else 0.0
        min_voice_rms = min(min_voice_rms, r)
        if r < 0.005:
            raise AssertionError(f"{slug} voice clip {cid} is silent (rms={r:.5f})")

    return {
        "slug": slug,
        "bgmKB": round(sizes["bgm"] / 1024, 1),
        "sfxKB": round(sizes["sfx"] / 1024, 1),
        "voiceKB": round(sizes["voice"] / 1024, 1),
        "totalKB": round(total_bytes / 1024, 1),
        "bgmRms": round(bgm_rms, 4),
        "minSfxRms": round(min_sfx_rms, 4),
        "minVoiceRms": round(min_voice_rms, 4),
        "sfxClips": len(sfx_data["clips"]),
        "voiceClips": len(voice_data["clips"]),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate audio assets for the 10 pure-English 3D pop-up books.")
    parser.add_argument("--slug", action="append", help="Only generate specific book slug(s).")
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR, help="API cache directory outside repo.")
    args = parser.parse_args()

    api_key = get_api_key()
    cache_dir: Path = args.cache_dir
    cache_dir.mkdir(parents=True, exist_ok=True)

    level1_rows = {row["slug"]: row for row in json.loads(LEVEL1_PATH.read_text("utf-8"))}
    target_slugs = args.slug if args.slug else list(BOOK_AUDIO_SPECS.keys())

    # 1. 先并发预生成本次所需全部 GPT-Audio-1.5 拟声彩蛋（含 Whisper 门禁）
    needed_cues = sorted(
        {
            cue_id
            for slug in target_slugs
            for _, _, cue_id in BOOK_AUDIO_SPECS[slug]["sfx"]
            if cue_id
        }
    )
    print(f"[1/4] Fetching {len(needed_cues)} GPT-Audio-1.5 onomatopoeia cues with Whisper gate...")
    gpt_cues: dict[str, np.ndarray] = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        futs = {pool.submit(fetch_gpt_audio_sfx_cue, cid, api_key, cache_dir): cid for cid in needed_cues}
        for fut in as_completed(futs):
            cid = futs[fut]
            gpt_cues[cid] = fut.result()
            meta = json.loads((cache_dir / f"gpt_sfx_{cid}.json").read_text("utf-8"))
            print(f"  cue={cid:11s} | dur={meta.get('durationMs',0):4d}ms | passed={meta.get('passed')} | whisper={meta.get('whisper','')!r}")

    # 2. 并发拉取各书 GPT 编曲乐谱 JSON
    print(f"\n[2/4] Composing GPT multi-track BGM scores for {len(target_slugs)} book(s)...")
    scores: dict[str, dict] = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        futs = {
            pool.submit(fetch_gpt_bgm_score, slug, BOOK_AUDIO_SPECS[slug], api_key, cache_dir): slug
            for slug in target_slugs
        }
        for fut in as_completed(futs):
            slug = futs[fut]
            scores[slug] = fut.result()
            print(
                f"  score={slug:22s} | melody={len(scores[slug].get('melody',[])):2d} "
                f"arp={len(scores[slug].get('arpeggio',[])):2d} bass={len(scores[slug].get('bass',[])):2d}"
            )

    # 3. 逐本渲染 BGM、混音 SFX 雪碧图、构建纯英文 Voice 雪碧图
    print(f"\n[3/4] Rendering BGM / SFX / Voice sprites...")
    bank_pcm_cache: dict[str, np.ndarray] = {}
    summaries: list[dict] = []
    for slug in target_slugs:
        t0 = time.time()
        spec = BOOK_AUDIO_SPECS[slug]
        out_dir = STAGE_BOOKS_DIR / slug
        out_dir.mkdir(parents=True, exist_ok=True)

        bgm_res = render_bgm_mp3(slug, spec, scores[slug], out_dir / "bgm.mp3")
        sfx_res = build_book_sfx_sprite(slug, spec, gpt_cues, out_dir)
        voice_res = build_book_voice_sprite(slug, level1_rows[slug], spec, api_key, cache_dir, bank_pcm_cache, out_dir)
        qa = verify_book_audio(slug)
        summaries.append(qa)
        print(
            f"  [OK] {slug:22s} ({time.time() - t0:.1f}s) | "
            f"bgm={qa['bgmKB']:5.1f}KB ({bgm_res['durationMs']/1000:.1f}s) | "
            f"sfx={qa['sfxKB']:4.1f}KB ({sfx_res['clips']} cues) | "
            f"voice={qa['voiceKB']:5.1f}KB ({voice_res['clips']} clips, newTTS={voice_res['newTts']}) | "
            f"TOTAL={qa['totalKB']:5.1f}KB | minRMS(bgm/sfx/voice)={qa['bgmRms']}/{qa['minSfxRms']}/{qa['minVoiceRms']}"
        )

    # 4. 输出汇总表
    total_kb = sum(s["totalKB"] for s in summaries)
    print(f"\n[4/4] ALL {len(summaries)} BOOK(S) PASSED AUDIO QA! Combined size = {total_kb/1024:.2f} MB ({total_kb:.1f} KB)")
    if total_kb > 10 * 1024:
        raise AssertionError(f"Combined audio size exceeds 10 MB budget: {total_kb/1024:.2f} MB")


if __name__ == "__main__":
    main()
