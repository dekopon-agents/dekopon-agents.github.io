const ink = "#0d0a2b", mint = "#74e9bd", gold = "#ffd66b", cyan = "#00d4ff", coral = "#ff5575";
const box = (ctx, color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
};
function label(ctx, text, x, y, color = "white") {
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "center";
    const w = Math.ceil(ctx.measureText(text).width / 2) + 4;
    box(ctx, ink, x - w, y - 10, 2 * w, 14);
    ctx.fillStyle = color;
    ctx.fillText(text, Math.round(x), Math.round(y));
}

export function makeDeke(scene) {
    const colors = { "#": ink, o: "#ff9229", a: "#ff6430", y: gold, g: mint, b: cyan, w: "white", t: "#086c82" };
    const face = [
        "        ##gg#       ",
        "       #oy##        ",
        "     ##oyoyy##      ",
        "    #oyooooooo#     ",
        "   #oyooooooooo#    ",
        "   #o###########    ",
        "  #ao#bb###o#bb##   ",
        "  #oo#b####o#b###   ",
        "  #ooa####ooo###    ",
        "  #aooooooooooo#    ",
        "   #aooo#www#oo#    ",
        "   #aaooo###oo#     ",
        "    #taaaaaaat#     ",
        "    #gygtwwtyg#     ",
        "    #tttg##gtt#     ",
        "    #oo##  #oo#     ",
        "   #ooo#   #ooo#    ",
        " ###################",
        "  #yyyywoooooyyyyw# ",
        "   ##aaaaaaaaaa##   ",
        "     ##########     "
    ];
    for (let frame = 0; frame < 3; frame++) {
        const texture = scene.textures.createCanvas("deke" + frame, 40, 44);
        const ctx = texture.context;
        face.forEach((row, y) => [...row].forEach((c, x) => {
            if (colors[c]) box(ctx, colors[c], 2*x, 2*y + (frame === 1 && y < 15 ? 2 : 0), 2, 2);
        }));
        for (const side of [0, 1]) {
            const x = side ? 31 : 0;
            const y = frame === 2 ? 16 : 21 + frame * 2;
            box(ctx, ink, x, y, 9, 7);
            box(ctx, "#ff9229", x + 2, y + 2, 5, 3);
        }
        texture.refresh();
    }
}

function scenery(ctx, scene, scroll, time) {
    const stage = scene.level.stage;
    const atlas = scene.textures.get("levels").getSourceImage();
    const offset = scene.reduced ? 0 : scroll;
    const far = Math.round(offset * .14);
    ctx.drawImage(atlas, 0, stage * 418 + 3, 1254, 410, -far, 0, 828, 270);
    // A second layer of distant passing clouds, bubble streams or window frames.
    for (let i = 0; i < 5; i++) {
        const x = i * 175 - Math.floor(offset * .32) % 175;
        if (stage === 0) {
            box(ctx, "#ffb7a766", x, 68, 68, 3);
            box(ctx, "#ffddaa88", x + 16, 65, 30, 3);
        } else if (stage === 1) {
            for (let n = 0; n < 6; n++) {
                const y = 245 - (time * 24 + n * 34) % 230;
                box(ctx, "#9af5ff88", x + Math.sin(n) * 12, y, 3, 3);
            }
        } else {
            box(ctx, "#0c0e30aa", x, 0, 5, 270);
            box(ctx, "#5d5499", x, 0, 1, 270);
        }
    }
    // Close silhouettes and passing reflections.
    for (let i = 0; i < 12; i++) {
        const x = i * 51 - Math.floor(offset * .65) % 51;
        box(ctx, ["#18366a", "#100e44", "#151134"][stage], x, 235 + i%3 * 4, 51, 36);
        box(ctx, ["#3b98c4", "#6232ad", "#52448f"][stage], x, 235 + i%3 * 4, 32, 2);
    }
}

function platform(ctx, p, stage, time) {
    const { x, y, width: w } = p;
    const edge = [mint, cyan, gold][stage];
    box(ctx, ink, x, y, w, 28);
    box(ctx, edge, x, y, w, 4);
    box(ctx, "#fff", x + 2, y, w - 4, 1);
    box(ctx, ["#15607b", "#3544a1", "#984d53"][stage], x + 3, y+5, w-6, 6);
    for (let n = 8; n < w - 10; n += 16) {
        box(ctx, "#383e72", x+n, y+16, 10, 6);
        box(ctx, edge, x+n, y+16, 8, 1);
    }
    if (stage === 2) {
        for (const leg of [x + 6, x + w - 16]) box(ctx, ink, leg, y+28, 10, 100);
    } else {
        box(ctx, edge, x + 6 + time * 55 % (w-22), y+18, 10, 3);
    }
    if (p.spike) {
        for (const center of [p.spike-8, p.spike+8]) {
            for (let row = 0; row < 8; row++) {
                box(ctx, ink, center-row-1, y-24+row*3, row*2+3, 3);
                box(ctx, coral, center-row, y-23+row*3, row*2+1, 3);
            }
            box(ctx, "#fff", center, y-18, 2, 9);
        }
        label(ctx, "stderr", p.spike, y-31, "#ffa1ae");
    }
}

function terminal(ctx, x, y, text, color) {
    box(ctx, ink, x-26, y-49, 52, 44);
    box(ctx, "#ffdbad", x-24, y-47, 48, 39);
    box(ctx, "#323059", x-21, y-44, 42, 30);
    box(ctx, color, x-18, y-41, 36, 24);
    box(ctx, ink, x-17, y-40, 34, 22);
    label(ctx, text, x, y-26, color);
    box(ctx, ink, x-16, y-7, 32, 7);
    box(ctx, color, x+15, y-12, 5, 2);
}

function vault(ctx, x, y) {
    box(ctx, ink, x-23, y-32, 46, 32);
    box(ctx, gold, x-7, y-46, 14, 14);
    box(ctx, ink, x-4, y-43, 8, 12);
    box(ctx, gold, x-11, y-34, 22, 15);
    box(ctx, ink, x-2, y-30, 4, 8);
    label(ctx, "Broker", x, y-6, mint);
}

function hazard(ctx, x, y, kind) {
    box(ctx, ink, x-11, y-10, 22, 20);
    if (kind === 0) {
        box(ctx, coral, x-7, y-8, 14, 16);
        box(ctx, "#fff", x-2, y-6, 4, 7);
        box(ctx, "#fff", x-2, y+3, 4, 3);
    } else if (kind === 1) {
        box(ctx, "#b3afff", x-10, y-6, 20, 12);
        box(ctx, ink, x-8, y-1, 7, 2);
        box(ctx, ink, x-6, y-3, 2, 6);
        box(ctx, coral, x+4, y-3, 4, 4);
    } else {
        box(ctx, coral, x-7, y, 14, 9);
        for (const n of [-6,0,6]) {
            box(ctx, gold, x+n-3, y-6, 6, 6);
            box(ctx, "white", x+n-2, y-8, 4, 6);
            box(ctx, "white", x+n-1, y, 2, 8);
        }
    }
}

export function render(scene) {
    const ctx = scene.backdrop.context;
    ctx.imageSmoothingEnabled = false;
    const scroll = Math.round(scene.cameras.main.scrollX);
    const t = scene.reduced ? 0 : scene.clock;
    const { stage, reviewer } = scene.level;
    scenery(ctx, scene, scroll, t);
    ctx.save();
    ctx.translate(-scroll, 0);
    const last = scene.ledges.length - 1;
    scene.ledges.forEach((p, i) => {
        if (p.end + p.gap < scroll || p.x > scroll + 480) return;
        if (stage === 2) {
            const atlas = scene.textures.get("tournament").getSourceImage();
            const prop = i === last ? 3 : (i + scene.state.index) % 3;
            const size = i === last ? 116 : 100;
            const left = i === last ? p.x - 26 : p.x + 4;
            const height = prop === 3 ? 0 : Math.round(Math.sin(t*6+i)*2);
            ctx.globalAlpha = .86;
            ctx.drawImage(atlas, prop%2 * 256, prop < 2 ? 0 : 256, 256, 256,
                left, p.y-size+7+height, size, size);
            ctx.globalAlpha = 1;
        }
        platform(ctx, p, stage, t);
        if (i === last) {
            terminal(ctx, scene.goal, p.y, reviewer || (scene.level.pipe ? "PIPE" : "GATE"), mint);
            if (stage === 1) vault(ctx, scene.goal+64, p.y);
            label(ctx, "USE", scene.goal, p.y-59, gold);
        } else {
            if (p.gap > 90) label(ctx, "DASH >>", p.end+50, p.y-35, gold);
            else if (!i) label(ctx, "127", p.end+p.gap/2, 252, coral);
            if (i === scene.mid && !scene.level.pipe) {
                box(ctx, "#fff", p.x+28, p.y-50, 2, 50);
                box(ctx, scene.saved ? mint : gold, p.x+30, p.y-50, 19, 12);
            }
        }
    });
    for (const item of scene.items) {
        if (scene.sandbox.fragments.includes(item.id)) continue;
        const y = Math.round(item.y + Math.sin(t*4)*3);
        box(ctx, ink, item.x-12, y-11, 24, 22);
        box(ctx, gold, item.x-10, y-9, 20, 18);
        label(ctx, ">_", item.x, y+3, gold);
    }
    for (const h of scene.hazards) {
        hazard(ctx, Math.round(h.x), Math.round(h.y), h.kind);
        if (h.kind && h.x > scene.hero.x+45 && h.x < scene.hero.x+200) {
            label(ctx, "One more round!", h.x, h.floor-98, gold);
        }
    }
    if (stage === 1) {
        box(ctx, "#d53150", scroll, scene.lava, 480, 270);
        for (let i = 0; i < 60; i++) {
            box(ctx, "#ff8d40", scroll+i*8, scene.lava + Math.sin(t*5+i)*2, 8, 8);
            box(ctx, gold, scroll+i*8, scene.lava + Math.sin(t*5+i)*2, 8, 2);
        }
        if (scene.lava < 263) label(ctx, "124", scroll+22, scene.lava-4, gold);
    }
    if (!scene.reduced && Math.abs(scene.hero.body.velocity.x) > 50) {
        for (let n=1; n<=7; n++) {
            box(ctx, n%2 ? mint : "white", scene.hero.x - scene.facing*(15+n*(scene.dash > 0 ? 9 : 3)),
                scene.hero.y+17+Math.sin(t*16+n)*4, 4, 2);
        }
    }
    ctx.restore();
    if (scene.banner && scene.bannerTime > 0) label(ctx, scene.banner, 240, 44, mint);
}
