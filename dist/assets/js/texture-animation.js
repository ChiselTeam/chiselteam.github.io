(() => {
    "use strict";
    function parse(image, metadata) {
        const animation = metadata?.animation;
        if (!animation) return null;
        const positive = value => Number.isInteger(value) && value > 0;
        const width = animation.width ?? (animation.height == null ? Math.min(image.width, image.height) : image.width);
        const height = animation.height ?? (animation.width == null ? Math.min(image.width, image.height) : image.height);
        if (!positive(width) || !positive(height) || image.width % width || image.height % height) throw Error("Invalid frame size");
        const count = (image.width / width) * (image.height / height);
        const duration = animation.frametime ?? 1;
        if (!positive(duration)) throw Error("Invalid frame duration");
        const raw = animation.frames ?? Array.from({length: count}, (_, index) => index);
        if (!Array.isArray(raw) || !raw.length) throw Error("Empty frame list");
        const frames = raw.map(frame => {
            const index = typeof frame === "number" ? frame : frame?.index;
            const time = typeof frame === "number" ? duration : (frame?.time ?? duration);
            if (!Number.isInteger(index) || index < 0 || index >= count || !positive(time)) throw Error("Invalid animation frame");
            return {index, time: time * 50};
        });
        return {width, height, frames, total: frames.reduce((sum, frame) => sum + frame.time, 0), interpolate: animation.interpolate === true};
    }

    function sample(image, animation, elapsed, canvas) {
        if (!animation) return image;
        const {width, height, frames} = animation;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        let time = elapsed % animation.total;
        let index = 0;
        while (index < frames.length - 1 && time >= frames[index].time) time -= frames[index++].time;
        const draw = frame => ctx.drawImage(image, (frame % (image.width / width)) * width,
            Math.floor(frame / (image.width / width)) * height, width, height, 0, 0, width, height);
        const blend = animation.interpolate ? time / frames[index].time : 0;
        ctx.globalAlpha = 1 - blend;
        draw(frames[index].index);
        if (blend) {
            ctx.globalCompositeOperation = "lighter";
            ctx.globalAlpha = blend;
            draw(frames[(index + 1) % frames.length].index);
        }
        return canvas;
    }
    window.TextureAnimation = {parse, sample};
})();
