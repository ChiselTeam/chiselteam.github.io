(() => {
    "use strict";
    const catalogUrl = new URL("../data/textures.json", document.currentScript.src);
    const get = id => document.getElementById(`texture-${id}`);
    const grid = get("grid");
    const dialog = get("dialog");
    const canvas = get("preview");
    const context = canvas.getContext("2d");
    const blockPreview = new window.TextureBlockPreview(get("block"), get("block-status"));
    const pageSize = 48;
    let blocks = [], filtered = [], page = 0, flat = null;
    const assetUrl = (project, id) => project.images + project.textures[id].path.split("/").map(encodeURIComponent).join("/");

    function updateFamilies() {
        const families = [...new Set(blocks.filter(block => !get("project").value || block.project.name === get("project").value).map(block => block.family))].sort();
        get("folder").replaceChildren(new Option("All families", ""), ...families.map(family => new Option(family.replaceAll("_", " "), family)));
    }
    function filter() {
        const words = get("search").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        filtered = blocks.filter(block => (!get("project").value || block.project.name === get("project").value) &&
            (!get("folder").value || block.family === get("folder").value) && words.every(word => block.search.includes(word)));
        page = 0;
        render();
    }
    function render() {
        grid.replaceChildren();
        const start = page * pageSize;
        for (const block of filtered.slice(start, start + pageSize)) {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.blockId = block.id;
            button.className = "texture-card-button";
            const thumb = document.createElement("span");
            thumb.className = "texture-thumb";
            thumb.setAttribute("aria-hidden", "true");
            // Background and foreground are both part of the block, never separate gallery entries.
            for (const id of block.preview) {
                const img = document.createElement("img");
                img.loading = "lazy";
                img.alt = "";
                img.src = assetUrl(block.project, id);
                img.addEventListener("error", () => { thumb.dataset.error = "Preview unavailable"; });
                thumb.append(img);
            }
            const label = document.createElement("span");
            label.className = "texture-name";
            label.textContent = block.label;
            const identifier = document.createElement("span");
            identifier.className = "texture-project-name";
            identifier.textContent = block.id;
            button.append(thumb, label, identifier);
            button.addEventListener("click", () => openPreview(block));
            grid.append(button);
        }
        get("status").textContent = filtered.length
            ? `${filtered.length.toLocaleString()} blocks · showing ${start + 1}–${Math.min(start + pageSize, filtered.length)}`
            : "No blocks match. Try a different name or clear the filters.";
        get("page").textContent = filtered.length ? `Page ${page + 1} of ${Math.ceil(filtered.length / pageSize)}` : "";
        get("previous").disabled = page === 0;
        get("next").disabled = start + pageSize >= filtered.length;
    }
    function drawFlat() {
        context.clearRect(0, 0, canvas.width, canvas.height);
        if (!flat) return;
        context.imageSmoothingEnabled = false;
        const tiles = get("view").value === "tiled" ? 3 : 1;
        const size = canvas.width / tiles;
        for (let y = 0; y < tiles; y++) for (let x = 0; x < tiles; x++) context.drawImage(flat, x * size, y * size, size, size);
    }
    function showPane(mode) {
        get("block-pane").hidden = mode !== "block";
        get("flat-pane").hidden = mode !== "flat";
        get("tab-block").setAttribute("aria-pressed", String(mode === "block"));
        get("tab-flat").setAttribute("aria-pressed", String(mode === "flat"));
        if (mode === "block") blockPreview.render();
        else drawFlat();
    }
    function openPreview(block) {
        blockPreview.clear();
        flat = null;
        drawFlat();
        get("title").textContent = block.label;
        get("detail").textContent = block.id;
        get("play").disabled = true;
        get("view").value = "single";
        get("shape").value = "single";
        blockPreview.shape = "single";
        blockPreview.reset();
        get("source").href = block.project.source + block.blockstate;
        get("original").href = assetUrl(block.project, block.preview[block.preview.length - 1]);
        get("block").setAttribute("aria-label", `3D preview of ${block.label}. Drag or use arrow keys to rotate. Plus and minus to zoom.`);
        dialog.showModal();
        showPane("block");
        blockPreview.load(block);
    }
    blockPreview.onFrame = source => { flat = source; if (!get("flat-pane").hidden) drawFlat(); };
    blockPreview.onReady = animated => { get("play").disabled = !animated; };
    blockPreview.onPlaying = playing => { get("play").textContent = playing ? "Pause animation" : "Play animation"; };
    blockPreview.onError = () => { get("play").disabled = true; };
    get("close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => { if (!dialog.open) { blockPreview.clear(); flat = null; } });
    get("shape").addEventListener("change", () => blockPreview.setShape(get("shape").value));
    get("camera-reset").addEventListener("click", () => blockPreview.reset());
    get("camera-front").addEventListener("click", () => blockPreview.setView("front"));
    get("zoom-in").addEventListener("click", () => blockPreview.setZoom(blockPreview.zoom * 1.15));
    get("zoom-out").addEventListener("click", () => blockPreview.setZoom(blockPreview.zoom / 1.15));
    get("tab-block").addEventListener("click", () => showPane("block"));
    get("tab-flat").addEventListener("click", () => showPane("flat"));
    get("play").addEventListener("click", () => blockPreview.setPlaying(!blockPreview.playing));
    get("view").addEventListener("change", drawFlat);
    get("search").addEventListener("input", filter);
    get("project").addEventListener("change", () => { updateFamilies(); filter(); });
    get("folder").addEventListener("change", filter);
    get("reset").addEventListener("click", () => { get("search").value = ""; get("project").value = ""; updateFamilies(); filter(); });
    for (const [id, direction] of [["previous", -1], ["next", 1]]) get(id).addEventListener("click", () => { page += direction; render(); grid.querySelector("button")?.focus(); });
    fetch(catalogUrl, {cache: "no-cache", signal: AbortSignal.timeout(15000)})
        .then(response => { if (!response.ok) throw Error("Catalog unavailable"); return response.json(); })
        .then(catalog => {
            blocks = catalog.projects.flatMap(project => project.blocks.map(block => ({...block, project,
                search: `${block.label} ${block.id} ${block.family}`.toLowerCase()})));
            for (const project of catalog.projects.filter(project => project.blocks.length)) get("project").add(new Option(project.name, project.name));
            updateFamilies();
            filter();
        })
        .catch(() => { get("status").textContent = "The block catalog couldn't be loaded. Reload to try again, or browse the source repositories below."; });
})();
