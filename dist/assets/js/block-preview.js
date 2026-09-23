/* Block model loading, CTM materials, and camera controls. */
(() => {
    "use strict";
    const add = (a, b) => a.map((value, i) => value + b[i]);
    const times = (v, n) => v.map(value => value * n);
    const key = v => v.join(",");
    const mod = (v, n) => ((v % n) + n) % n;
    // Each face uses screen-right and screen-down axes when viewed from outside.
    const faces = [
        {name: "south", n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0], shade: .9},
        {name: "north", n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0], shade: .8},
        {name: "east", n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0], shade: .72},
        {name: "west", n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0], shade: .78},
        {name: "up", n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], shade: 1},
        {name: "down", n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1], shade: .6}
    ];
    function positions(shape) {
        if (shape === "row") return [[-1, 0, 0], [0, 0, 0], [1, 0, 0]];
        if (shape === "column") return [[0, -1, 0], [0, 0, 0], [0, 1, 0]];
        if (shape === "wall" || shape === "ring") {
            const blocks = [];
            for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
                if (shape !== "ring" || x || y) blocks.push([x, y, 0]);
            }
            return blocks;
        }
        if (shape === "corner") return [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, -1], [0, 1, -1]];
        return [[0, 0, 0]];
    }
    const makeCanvas = () => { const c = document.createElement("canvas"); c.width = c.height = 64; return c; };
    const urlPath = path => path.split("/").map(encodeURIComponent).join("/");

    class BlockPreview {
        constructor(canvas, status) {
            this.canvas = canvas;
            try { this.scene = window.TextureBlockScene ? new window.TextureBlockScene(canvas) : null; }
            catch { this.scene = null; }
            this.context = this.scene ? null : canvas.getContext("2d");
            this.zoom = 1;
            if (this.scene) this.scene.onRestore = () => this.render();
            if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.render()).observe(canvas);
            this.status = status;
            this.yaw = -.65;
            this.pitch = .48;
            this.shape = "single";
            this.serial = 0;
            this.cache = new Map();
            let drag = null;
            canvas.addEventListener("pointerdown", event => {
                drag = [event.clientX, event.clientY];
                canvas.setPointerCapture(event.pointerId);
            });
            canvas.addEventListener("pointermove", event => {
                if (!drag) return;
                this.yaw += (event.clientX - drag[0]) * .012;
                this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch + (event.clientY - drag[1]) * .012));
                drag = [event.clientX, event.clientY];
                this.render();
            });
            for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(name, () => { drag = null; });
            canvas.addEventListener("wheel", event => {
                event.preventDefault();
                this.setZoom(this.zoom * Math.exp(-event.deltaY * .001));
            }, {passive: false});
            canvas.addEventListener("keydown", event => {
                if (["+", "=", "-"].includes(event.key)) {
                    event.preventDefault();
                    this.setZoom(this.zoom * (event.key === "-" ? .9 : 1.1));
                    return;
                }
                if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
                event.preventDefault();
                this.yaw += event.key === "ArrowLeft" ? -.15 : event.key === "ArrowRight" ? .15 : 0;
                this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch + (event.key === "ArrowUp" ? -.15 : event.key === "ArrowDown" ? .15 : 0)));
                this.render();
            });
        }

        async load(block) {
            const serial = ++this.serial;
            this.stopAnimation();
            this.cache.clear();
            this.scene?.release();
            this.material = null;
            this.status.dataset.mode = "loading";
            this.status.textContent = "Loading block…";
            this.render();
            const assets = new Map();
            const loadAsset = id => {
                if (!assets.has(id)) assets.set(id, (async () => {
                    const entry = block.project.textures[id];
                    if (!entry) throw Error(`Missing texture: ${id}`);
                    const image = new Image();
                    image.crossOrigin = "anonymous";
                    await new Promise((resolve, reject) => {
                        const timeout = setTimeout(() => reject(Error("Texture request timed out")), 15000);
                        image.onload = () => { clearTimeout(timeout); resolve(); };
                        image.onerror = () => { clearTimeout(timeout); reject(Error("A block texture could not be loaded")); };
                        image.src = block.project.images + urlPath(entry.path);
                    });
                    const animation = window.TextureAnimation.parse(image, {animation: entry.animation});
                    return {image, animation, canvas: document.createElement("canvas")};
                })());
                return assets.get(id);
            };
            try {
                const layers = await Promise.all(block.layers.map(async layer => {
                    const slots = {};
                    const faceSlots = {};
                    await Promise.all(Object.entries(layer.slots).map(async ([slot, id]) => { slots[slot] = await loadAsset(id); }));
                    await Promise.all(Object.entries(layer.faces || {}).map(async ([face, info]) => { faceSlots[face] = {...info, asset: await loadAsset(info.texture)}; }));
                    return {...layer, slots, faceSlots};
                }));
                if (serial !== this.serial) return;
                this.assets = await Promise.all(assets.values());
                this.elapsed = 0;
                this.material = {layers, blockId: block.id};
                this.updateFrames();
                const supported = new Set(["plain", "standard", "tbs", "ctmh", "ctmv", "bookshelf", "multiblock_2x2", "multiblock_3x3", "multiblock_4x4"]);
                const unsupported = layers.filter(layer => !supported.has(layer.kind)).map(layer => layer.kind);
                this.status.dataset.mode = unsupported.length ? "partial" : "model";
                this.status.textContent = unsupported.length
                    ? `${unsupported.join(", ")} uses its base appearance here; that connection algorithm is not supported yet.`
                    : `${layers.length > 1 ? layers.length + " layers · " : ""}${[...new Set(layers.map(layer => layer.kind === "plain" ? "Block model" : layer.kind.replaceAll("_", " ") + " CTM"))].join(" + ")}`;
                this.animated = this.assets.some(asset => asset.animation?.frames.length > 1);
                this.render();
                this.onReady?.(this.animated);
                this.setPlaying(this.animated && !matchMedia("(prefers-reduced-motion: reduce)").matches);
            } catch (error) {
                if (serial !== this.serial) return;
                this.status.dataset.mode = "error";
                this.status.textContent = error.message + ". Close the preview and try again.";
                this.onError?.(error);
            }
        }

        updateFrames() {
            for (const asset of this.assets || []) asset.current = window.TextureAnimation.sample(asset.image, asset.animation, this.elapsed, asset.canvas);
        }
        stopAnimation() { if (this.animationRequest) cancelAnimationFrame(this.animationRequest); this.playing = false; }
        setPlaying(value) {
            this.stopAnimation();
            this.playing = value;
            this.onPlaying?.(value);
            if (!value) return;
            let previous = null;
            let rendered = 0;
            const tick = now => {
                if (!this.playing) return;
                if (!document.hidden && previous !== null) this.elapsed += now - previous;
                previous = document.hidden ? null : now;
                if (!document.hidden && now - rendered >= 50) {
                    rendered = now;
                    this.updateFrames();
                    this.cache.clear();
                    this.scene?.release();
                    this.render();
                }
                this.animationRequest = requestAnimationFrame(tick);
            };
            this.animationRequest = requestAnimationFrame(tick);
        }

        clear() { this.stopAnimation(); ++this.serial; this.material = null; this.cache.clear(); this.scene?.release(); this.render(); }
        setShape(shape) { this.shape = shape; this.cache.clear(); this.scene?.release(); this.render(); }
        setZoom(value) { this.zoom = Math.max(.55, Math.min(1.8, value)); this.render(); }
        setView(view) { this.yaw = view === "front" ? 0 : -.65; this.pitch = view === "front" ? 0 : .48; this.render(); }
        reset() { this.yaw = -.65; this.pitch = .48; this.zoom = 1; this.render(); }

        faceTexture(face, position, occupied) {
            const id = `${face.name}:${key(position)}:${[...occupied].join(";")}`;
            if (this.cache.has(id)) return this.cache.get(id);
            const canvas = makeCanvas();
            const ctx = canvas.getContext("2d");
            ctx.imageSmoothingEnabled = false;
            const current = asset => asset?.current || asset;
            const draw = (target, asset, sx=0, sy=0, sw=1, sh=1, dx=0, dy=0, dw=64, dh=64) => {
                const image = current(asset);
                if (image) target.drawImage(image, sx * image.width, sy * image.height, sw * image.width, sh * image.height, dx, dy, dw, dh);
            };
            const faceType = face.name === "up" ? "top" : face.name === "down" ? "bottom" : "side";
            for (const layer of this.material.layers || [this.material]) {
                const part = makeCanvas();
                const paint = part.getContext("2d");
                paint.imageSmoothingEnabled = false;
                const {slots, kind} = layer;
                if (kind === "plain") {
                    const info = layer.faceSlots?.[face.name];
                    const asset = info?.asset || slots[face.name] || slots.all || slots.side;
                    if (info?.rotation) { paint.translate(32,32); paint.rotate(info.rotation * Math.PI / 180); paint.translate(-32,-32); }
                    const uv = info?.uv || [0,0,16,16];
                    draw(paint, asset, uv[0]/16, uv[1]/16, (uv[2]-uv[0])/16, (uv[3]-uv[1])/16);
                    if (layer.shade !== false && !layer.emissivity) {
                        paint.globalCompositeOperation = "source-atop";
                        paint.fillStyle = `rgba(0,0,0,${1-face.shade})`;
                        paint.fillRect(0,0,64,64);
                    }
                    ctx.drawImage(part,0,0);
                    continue;
                }
                const fallback = slots.all || slots.layer0;
                const base = (kind === "tbs" && slots[faceType]) || slots.base_texture || fallback;
                draw(paint, base);
                if (layer.shade !== false && !layer.baseEmissivity) {
                    paint.globalCompositeOperation = "source-atop";
                    paint.fillStyle = `rgba(0,0,0,${1-face.shade})`;
                    paint.fillRect(0,0,64,64);
                    paint.globalCompositeOperation = "source-over";
                }
                const overlay = makeCanvas();
                const ink = overlay.getContext("2d");
                ink.imageSmoothingEnabled = false;
                const none = (kind === "tbs" && slots[`overlay_${faceType}`]) || slots.overlay_texture || fallback;
                const connected = (kind === "tbs" && slots[`overlay_${faceType}_connected`]) || slots.overlay_connected || fallback;
                const allowed = !layer.connectedFaces || layer.connectedFaces.includes("all") || layer.connectedFaces.includes(face.name);
                const selfConnects = !layer.connectsTo || layer.connectsTo.some(rule => rule.id === this.material.blockId && !rule.state);
                const neighbor = (x,y) => {
                    if (!allowed || !selfConnects) return false;
                    const target = add(position, add(times(face.u,x),times(face.v,y)));
                    return occupied.has(key(target)) && !occupied.has(key(add(target,face.n)));
                };
                const overlayVisible = allowed || layer.overlayAllFaces;
                if (overlayVisible && ["standard", "tbs"].includes(kind)) {
                    for (let y=0;y<2;y++) for (let x=0;x<2;x++) {
                        const h=neighbor(x?1:-1,0), v=neighbor(0,y?1:-1);
                        const diagonal=h && v && neighbor(x?1:-1,y?1:-1);
                        const logic = diagonal ? "cornerless" : h && v ? "corner" : h ? "vertical" : v ? "horizontal" : "none";
                        const standalone = slots[`standard_${kind === "tbs" ? faceType + "_" : ""}${logic}`];
                        if (standalone) draw(ink,standalone,x/2,y/2,.5,.5,x*32,y*32,32,32);
                        else if (logic === "none") draw(ink,none,x/2,y/2,.5,.5,x*32,y*32,32,32);
                        else {
                            const tileX = diagonal ? 0 : v ? 1 : 0, tileY = diagonal ? 0 : h ? 1 : 0;
                            draw(ink,connected,(tileX*2+x)/4,(tileY*2+y)/4,.25,.25,x*32,y*32,32,32);
                        }
                    }
                } else if (overlayVisible && kind.startsWith("multiblock_")) {
                    const size=Number(kind.slice(-1));
                    // CTM uses world coordinates for atlas selection, not the mirrored face UV axes.
                    const column=mod(face.name === "east" || face.name === "west" ? position[2] : position[0],size);
                    const row=face.name === "up" || face.name === "down" ? mod(position[2],size) : size-1-mod(position[1],size);
                    draw(ink,slots[`overlay_${size}x${size}`] || none,column/size,row/size,1/size,1/size);
                } else if (overlayVisible && ["ctmh","ctmv","bookshelf"].includes(kind)) {
                    const vertical=kind === "ctmv";
                    const first=vertical ? neighbor(0,-1) : neighbor(-1,0);
                    const second=vertical ? neighbor(0,1) : neighbor(1,0);
                    const logic=first && second ? "both" : first ? (vertical ? "bottom" : "right") : second ? (vertical ? "top" : "left") : "none";
                    const direction=vertical ? "vertical" : "horizontal";
                    const standalone=slots[`${direction}_${logic}`];
                    const coords=vertical ? {none:[0,0],both:[0,1],top:[1,0],bottom:[1,1]} : {none:[0,0],both:[1,0],right:[0,1],left:[1,1]};
                    if (standalone) draw(ink,standalone);
                    else {const [x,y]=coords[logic];draw(ink,slots[`overlay_${direction}`] || none,x/2,y/2,.5,.5);}
                } else if (overlayVisible) draw(ink,none);
                if (layer.shade !== false && !layer.emissivity) {
                    ink.globalCompositeOperation="source-atop";
                    ink.fillStyle=`rgba(0,0,0,${1-face.shade})`;
                    ink.fillRect(0,0,64,64);
                }
                paint.drawImage(overlay,0,0);
                ctx.drawImage(part,0,0);
            }
            this.cache.set(id,canvas);
            return canvas;
        }

        render() {
            const ctx = this.context;
            if (this.scene) this.scene.clear();
            else if (ctx) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            if (!this.material) return;
            this.onFrame?.(this.faceTexture(faces[0], [0,0,0], new Set(["0,0,0"])));
            const blocks = positions(this.shape);
            const occupied = new Set(blocks.map(key));
            const center = [0, 1, 2].map(i => (Math.min(...blocks.map(b => b[i])) + Math.max(...blocks.map(b => b[i]))) / 2);
            const dimensions = [0, 1, 2].map(i => Math.max(...blocks.map(b => b[i])) - Math.min(...blocks.map(b => b[i])) + 1);
            const radius = Math.hypot(...dimensions) / 2;
            const distance = radius * 3.4;
            const rotate = ([x, y, z]) => {
                const a = x * Math.cos(this.yaw) + z * Math.sin(this.yaw);
                const b = -x * Math.sin(this.yaw) + z * Math.cos(this.yaw);
                return [a, -y * Math.cos(this.pitch) + b * Math.sin(this.pitch), y * Math.sin(this.pitch) + b * Math.cos(this.pitch)];
            };
            const quads = [];
            for (const block of blocks) for (const face of faces) {
                if (occupied.has(key(add(block, face.n))) || rotate(face.n)[2] <= 0) continue;
                const c = add(add(block, times(center, -1)), times(face.n, .5));
                const corners = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([u, v]) => rotate(add(c, add(times(face.u, u), times(face.v, v)))));
                quads.push({corners, face, block, depth: rotate(c)[2]});
            }
            quads.sort((a, b) => a.depth - b.depth);
            if (this.scene) {
                this.scene.draw(quads.map(quad => ({...quad, texture: this.faceTexture(quad.face, quad.block, occupied)})), distance, this.zoom);
                return;
            }
            if (!ctx) return;
            const points = quads.flatMap(q => q.corners);
            if (!points.length) return;
            const scale = Math.min(this.canvas.width, this.canvas.height) * .4 / radius * this.zoom;
            quads.sort((a, b) => a.depth - b.depth);
            for (const quad of quads) {
                const p = quad.corners.map(([x, y]) => [x * scale + this.canvas.width / 2, y * scale + this.canvas.height / 2]);
                ctx.save();
                ctx.setTransform((p[1][0] - p[0][0]) / 64, (p[1][1] - p[0][1]) / 64, (p[3][0] - p[0][0]) / 64, (p[3][1] - p[0][1]) / 64, p[0][0], p[0][1]);
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(this.faceTexture(quad.face, quad.block, occupied), 0, 0);
                ctx.restore();
            }
        }
    }
    window.TextureBlockPreview = BlockPreview;
})();
