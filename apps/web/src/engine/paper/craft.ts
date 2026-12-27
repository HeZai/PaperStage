import * as THREE from 'three/src/Three.Core.js';
import { paint, type Illustration, type PaperContext, type Print } from './art.ts';
import type { Diorama } from './diorama.ts';
import { grain, randomSource } from './paint.ts';

export function pivot(parent: THREE.Object3D, x: number, y: number, z: number) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

/** Mount a leaf with its pivot along one side instead of at its centre. */
export function door(
  set: Diorama,
  parent: THREE.Object3D,
  art: Illustration | Print,
  {
    x = 0,
    y = 0,
    z = 0,
    w,
    h,
    side,
  }: { x?: number; y?: number; z?: number; w: number; h: number; side: -1 | 1 },
) {
  const hinge = pivot(parent, x + (side * w) / 2, y, z);
  const panel = set.card(art, {
    x: (-side * w) / 2,
    z: 0,
    w,
    h,
    lean: 0,
    parent: hinge,
    duplex: art !== 'fridge',
  });
  return { hinge, panel };
}

export function wood(ctx: PaperContext, base: string, width: number, height: number, seed = 177) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  const rand = randomSource(seed);
  for (let i = 0; i < 230; i++) {
    const y = rand() * height;
    ctx.lineWidth = rand() * 5;
    ctx.strokeStyle = rand() < 0.55 ? '#83502a24' : '#fff5bd38';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(width * 0.4, y - 13 * rand(), width * 0.7, y + rand() * 10, width, y);
    ctx.stroke();
  }
  grain(ctx);
}

export function heart(c: PaperContext, x: number, y: number, s: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = color;
  c.fill(new Path2D('M0 8C-17 -3 -5 -14 0 -6C6 -15 16 -3 0 8Z'));
  c.restore();
}

export function shutter(flip: boolean) {
  return paint(235, 410, (c) => {
    if (flip) {
      c.translate(235, 0);
      c.scale(-1, 1);
    }
    c.beginPath();
    c.roundRect(7, 7, 221, 396, 14);
    c.clip();
    wood(c, '#86bdbb', 235, 410);
    c.fillStyle = '#49787f';
    c.fillRect(20, 26, 193, 356);
    c.fillStyle = '#668d89';
    c.fillRect(24, 31, 186, 347);
    for (let y = 35; y < 356; y += 32) {
      c.fillStyle = '#85b6b1';
      c.fillRect(25, y, 183, 26);
      c.fillStyle = '#bee0c9';
      c.fillRect(25, y, 183, 6);
    }
    c.fillStyle = '#9bc8b8';
    c.fillRect(5, 172, 222, 61);
    c.fillStyle = '#b3d7c9';
    c.fillRect(5, 172, 222, 7);
    heart(c, 110, 205, 2.6, '#45716c');
    c.fillStyle = '#875223';
    c.beginPath();
    c.arc(204, 206, 20, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffc556';
    c.beginPath();
    c.arc(204, 200, 17, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#fff2a8';
    c.beginPath();
    c.arc(208, 193, 6, 0, Math.PI * 2);
    c.fill();
    grain(c);
  });
}

export function coldShelf() {
  return paint(290, 540, (c) => {
    c.beginPath();
    c.roundRect(4, 4, 282, 532, 42);
    c.clip();
    c.fillStyle = '#89b889';
    c.fillRect(0, 0, 290, 540);
    const g = c.createLinearGradient(0, 0, 0, 500);
    g.addColorStop(0, '#cde8d7');
    g.addColorStop(1, '#98bfb7');
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(20, 22, 250, 488, 28);
    c.fill();
    c.lineWidth = 9;
    c.strokeStyle = '#f5ffe3';
    c.stroke();
    for (let i = 0; i <= 2; i++) {
      c.fillStyle = '#638585';
      c.fillRect(23, 148 + i * 148, 244, 15);
      c.fillStyle = '#fffce6';
      c.fillRect(23, 141 + i * 148, 244, 10);
    }
    for (const x of [73, 157]) {
      c.fillStyle = '#fffce7';
      c.beginPath();
      c.roundRect(x - 28, 80, 54, 62, 14);
      c.fill();
      c.fillStyle = '#db6451';
      c.fillRect(x - 29, 81, 56, 12);
      heart(c, x, 116, 1.4, '#eb825f');
    }
    for (const x of [84, 144, 204]) {
      c.fillStyle = '#f9d591';
      c.beginPath();
      c.ellipse(x, 415, 25, 24, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#779b56';
      c.beginPath();
      c.ellipse(x - 6, 388, 12, 5, 0.6, 0, Math.PI * 2);
      c.fill();
    }
    grain(c);
  });
}

export function cabinetFront() {
  return paint(780, 300, (c) => {
    wood(c, '#cc8746', 780, 300);
    for (const x of [28, 272, 516]) {
      c.fillStyle = '#719577';
      c.fillRect(x, 50, 235, 222);
      c.fillStyle = '#9fbe8f';
      c.fillRect(x + 10, 60, 215, 202);
      c.strokeStyle = '#e5ecba';
      c.lineWidth = 5;
      c.strokeRect(x + 24, 76, 188, 163);
      c.fillStyle = '#74422d';
      c.beginPath();
      c.arc(x + 117, 97, 16, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffd176';
      c.beginPath();
      c.arc(x + 117, 92, 13, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#795130';
    c.fillRect(0, 31, 780, 14);
    c.fillStyle = '#fee4aa';
    c.fillRect(0, 4, 780, 10);
    grain(c);
  });
}

export function wheelFace() {
  return paint(480, 480, (c) => {
    c.translate(240, 240);
    c.beginPath();
    c.arc(0, 0, 235, 0, Math.PI * 2);
    c.fillStyle = '#ad6a30';
    c.fill();
    for (let k = 0; k < 6; ++k) {
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 225, (-Math.PI * 2) / 3, -Math.PI / 3);
      c.closePath();
      c.fillStyle = ['#ffde7b', '#f19474', '#91c9bc', '#ffca69', '#a5bd77', '#efd99d'][k]!;
      c.fill();
      c.save();
      c.translate(0, -148);
      c.fillStyle = '#fff1c9';
      c.beginPath();
      c.arc(0, 0, 62, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#59341c';
      for (const x of [-24, 24]) {
        c.beginPath();
        c.ellipse(x, -10, 7, k % 2 ? 5 : 10, k * 0.14, 0, Math.PI * 2);
        c.fill();
      }
      c.lineWidth = 6;
      c.strokeStyle = '#59341c';
      c.lineCap = 'round';
      c.beginPath();
      if (k % 3 === 0) c.arc(0, 18, 12, 0, Math.PI * 2);
      if (k % 3 === 1) {
        c.moveTo(-23, 9);
        c.quadraticCurveTo(0, 43, 23, 9);
      }
      if (k % 3 === 2) {
        c.moveTo(-20, 28);
        c.quadraticCurveTo(0, 0, 20, 28);
      }
      c.stroke();
      c.restore();
      c.rotate(Math.PI / 3);
    }
    c.lineWidth = 5;
    c.strokeStyle = '#fff8cc';
    c.setLineDash([13, 12]);
    c.beginPath();
    c.arc(0, 0, 216, 0, Math.PI * 2);
    c.stroke();
    for (const [r, color] of [
      [47, '#986029'],
      [38, '#ffdfa7'],
      [29, '#e99a45'],
      [13, '#ffefbd'],
    ] as const) {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fillStyle = color;
      c.fill();
    }
    c.resetTransform();
    grain(c);
  });
}

/** Embossed pull and slot. The centre of the moving brass stud is the drag anchor. */
export function pull(set: Diorama, id: string, x: number, z: number, vertical = false, label?: string) {
  const tab = set.spread!.mechanisms.find((m) => m.id === id)!;
  if (tab.type !== 'pull-tab') throw new Error('Pulls require a tab');
  const travel = tab.travelDistance;
  const rail = paint(530, 146, (c) => {
    c.beginPath();
    c.roundRect(3, 3, 524, 140, 67);
    c.clip();
    wood(c, '#db963f', 530, 146);
    c.lineWidth = 12;
    c.strokeStyle = '#fff5c6';
    c.stroke();
    c.beginPath();
    c.roundRect(48, 38, 432, 75, 40);
    c.fillStyle = '#97542a';
    c.fill();
    c.beginPath();
    c.roundRect(54, 45, 420, 53, 30);
    c.fillStyle = '#6c4024';
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = '#efb95f';
    c.beginPath();
    c.moveTo(83, 92);
    c.lineTo(444, 92);
    c.stroke();
  });
  const stud = paint(260, 231, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 222);
    g.addColorStop(0, '#ffdc66');
    g.addColorStop(0.63, '#ffab14');
    g.addColorStop(1, '#ee7618');
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    c.roundRect(8, 8, 244, 216, 87);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#9d511d';
    c.lineWidth = 12;
    c.stroke();
    c.strokeStyle = '#ffefb3';
    c.lineWidth = 4;
    c.setLineDash([8, 10]);
    c.beginPath();
    c.roundRect(26, 24, 208, 183, 70);
    c.stroke();
    c.setLineDash([]);
    c.lineWidth = 24;
    for (const u of [1, 0]) {
      c.beginPath();
      c.moveTo(79, 116 + u * 6);
      c.lineTo(180, 116 + u * 6);
      c.moveTo(139, 73 + u * 6);
      c.lineTo(182, 116 + u * 6);
      c.lineTo(139, 159 + u * 6);
      c.strokeStyle = u ? '#d37516' : '#fffdea';
      c.stroke();
    }
    grain(c);
  });
  const frame = set.hinge(x, z, 0.19, vertical ? 0.43 : 0.256);
  frame.rotation.order = 'XYZ';
  const orient = pivot(frame, 0, 0, 0);
  orient.rotation.x = vertical ? -0.05 : -1.03;
  orient.rotation.z = vertical ? Math.PI / 2 : 0;
  set.card(rail, {
    parent: orient,
    x: travel * 0.5,
    y: -0.207,
    z: 0,
    w: travel + 0.62,
    h: 0.414,
    lean: 0,
    rim: 2,
  });
  const handle = pivot(orient, 0, 0, 0.067);
  set.card(stud, {
    parent: handle,
    x: 0,
    y: -0.246,
    z: 0,
    w: 0.59,
    h: 0.51,
    lean: 0,
    rim: 3,
    thickness: 0.046,
  });
  set.bind(handle, tab.id, label ?? tab.label, [0, 0, 0]);
  orient.userData.handle = tab.id;
  set.update(({ value, wave }) => {
    handle.position.x = value(tab.id) * travel;
    handle.position.z = 0.067 + 0.04 * wave(tab.id);
  });
  return handle;
}

export function pickets() {
  return paint(290, 330, (c) => {
    for (let j = 0; j < 4; j++) {
      const x = j * 72 + 4;
      c.fillStyle = ['#ecc486', '#ffdd99', '#efbf76', '#fad794'][j]!;
      c.beginPath();
      c.moveTo(x, 323);
      c.lineTo(x, 53);
      c.lineTo(x + 32, 11);
      c.lineTo(x + 64, 53);
      c.lineTo(x + 64, 323);
      c.closePath();
      c.fill();
      c.strokeStyle = '#995a29';
      c.lineWidth = 5;
      c.stroke();
      c.fillStyle = '#fff0b1';
      c.fillRect(x + 6, 61, 7, 253);
      c.lineWidth = 2;
      c.strokeStyle = '#c1844d';
      c.strokeRect(x + 20, 76, 23, 181);
    }
    c.lineWidth = 29;
    c.strokeStyle = '#bc7841';
    c.beginPath();
    c.moveTo(12, 90);
    c.lineTo(276, 243);
    c.stroke();
    for (const y of [67, 249]) {
      c.fillStyle = '#ad6d34';
      c.fillRect(0, y, 290, 45);
      c.fillStyle = '#edb568';
      c.fillRect(0, y, 290, 33);
      c.fillStyle = '#fff2b8';
      c.fillRect(0, y, 290, 5);
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#71472b';
        c.beginPath();
        c.arc(36 + i * 72, y + 20, 6, 0, Math.PI * 2);
        c.fill();
      }
    }
    grain(c);
  });
}

export function stem() {
  return paint(314, 466, (c) => {
    c.lineCap = 'round';
    c.lineWidth = 23;
    c.strokeStyle = '#5d7e30';
    c.beginPath();
    c.moveTo(151, 453);
    c.quadraticCurveTo(195, 211, 136, 12);
    c.stroke();
    for (const flip of [false, true]) {
      c.save();
      if (flip) {
        c.translate(315, 100);
        c.scale(-1, 1);
      }
      c.fillStyle = flip ? '#5d922b' : '#7caa48';
      c.fill(new Path2D('M169 336 Q143 172 14 186 Q8 331 169 336'));
      c.fillStyle = '#98b943';
      c.fill(new Path2D('M169 336 Q143 172 14 186 Q81 263 169 336'));
      c.strokeStyle = '#d8d567';
      c.lineWidth = 4;
      c.stroke(new Path2D('M173 336 Q83 274 31 208 M83 270 L44 258 M91 269 L82 230'));
      c.restore();
    }
    grain(c, 0.076);
  });
}

export function sparkle(color = '#ffb62c') {
  return paint(100, 100, (c) => {
    c.fillStyle = color;
    c.strokeStyle = '#fffcce';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(50, 3);
    for (let j = 0; j < 4; j++) {
      c.quadraticCurveTo(56, 45, 97, 50);
      c.translate(50, 50);
      c.rotate(Math.PI / 2);
      c.translate(-50, -50);
    }
    c.fill();
    c.stroke();
  });
}
