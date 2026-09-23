/* Dependency-free perspective rendering for the block preview. */
(() => {
    "use strict";
    class BlockScene {
        constructor(canvas) {
            this.canvas = canvas;
            this.gl = canvas.getContext("webgl", {alpha: true, antialias: true, premultipliedAlpha: false});
            if (!this.gl) throw Error("WebGL unavailable");
            this.textures = new Map();
            this.initialize();
            canvas.addEventListener("webglcontextlost", event => { event.preventDefault(); });
            canvas.addEventListener("webglcontextrestored", () => {
                this.textures.clear();
                this.initialize();
                this.onRestore?.();
            });
        }
        initialize() {
            const gl = this.gl;
            const compile = (type, source) => {
                const shader = gl.createShader(type);
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
                return shader;
            };
            const vertex = compile(gl.VERTEX_SHADER, `
                attribute vec3 position;
                attribute vec2 uv;
                uniform float distance;
                uniform float aspect;
                uniform float zoom;
                varying vec2 textureUV;
                void main() {
                    float depth = distance - position.z;
                    float near = 0.1;
                    float far = 100.0;
                    gl_Position = vec4(position.x * 2.2 * zoom / aspect,
                        -position.y * 2.2 * zoom,
                        (far + near) / (far - near) * depth - 2.0 * far * near / (far - near), depth);
                    textureUV = uv;
                }
            `);
            const fragment = compile(gl.FRAGMENT_SHADER, `
                precision mediump float;
                uniform sampler2D image;
                varying vec2 textureUV;
                void main() {
                    vec4 color = texture2D(image, textureUV);
                    if (color.a < 0.01) discard;
                    gl_FragColor = color;
                }
            `);
            this.program = gl.createProgram();
            gl.attachShader(this.program, vertex);
            gl.attachShader(this.program, fragment);
            gl.linkProgram(this.program);
            if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(this.program));
            gl.deleteShader(vertex);
            gl.deleteShader(fragment);
            this.buffer = gl.createBuffer();
            this.position = gl.getAttribLocation(this.program, "position");
            this.uv = gl.getAttribLocation(this.program, "uv");
        }
        clear() {
            const gl = this.gl;
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        }
        release() {
            for (const texture of this.textures.values()) this.gl.deleteTexture(texture);
            this.textures.clear();
        }
        draw(quads, distance, zoom) {
            const gl = this.gl;
            if (gl.isContextLost()) return;
            const rect = this.canvas.getBoundingClientRect();
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const width = Math.max(1, Math.round(rect.width * ratio));
            const height = Math.max(1, Math.round(rect.height * ratio));
            if (!rect.width || !rect.height) return;
            if (this.canvas.width !== width || this.canvas.height !== height) {
                this.canvas.width = width;
                this.canvas.height = height;
            }
            gl.viewport(0, 0, width, height);
            gl.depthMask(true);
            this.clear();
            gl.useProgram(this.program);
            gl.uniform1f(gl.getUniformLocation(this.program, "distance"), distance);
            gl.uniform1f(gl.getUniformLocation(this.program, "aspect"), width / height);
            gl.uniform1f(gl.getUniformLocation(this.program, "zoom"), zoom);
            gl.uniform1i(gl.getUniformLocation(this.program, "image"), 0);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
            gl.enableVertexAttribArray(this.position);
            gl.enableVertexAttribArray(this.uv);
            gl.vertexAttribPointer(this.position, 3, gl.FLOAT, false, 20, 0);
            gl.vertexAttribPointer(this.uv, 2, gl.FLOAT, false, 20, 12);
            const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
            // Back-to-front order also keeps translucent faces readable.
            for (const quad of quads) {
                let texture = this.textures.get(quad.texture);
                if (!texture) {
                    texture = gl.createTexture();
                    gl.bindTexture(gl.TEXTURE_2D, texture);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, quad.texture);
                    this.textures.set(quad.texture, texture);
                }
                gl.bindTexture(gl.TEXTURE_2D, texture);
                const vertices = [0, 1, 2, 0, 2, 3].flatMap(i => [...quad.corners[i], ...uv[i]]);
                gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
                gl.drawArrays(gl.TRIANGLES, 0, 6);
            }
        }
    }
    window.TextureBlockScene = BlockScene;
})();
