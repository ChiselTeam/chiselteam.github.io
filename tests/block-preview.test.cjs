const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function canvas() {
    const calls = [];
    const context = {drawImage: (...args) => calls.push(args), clearRect() { calls.length = 0; }, fillRect() {}, save() {}, restore() {}, setTransform() {}, translate() {}, rotate() {}};
    return {width: 600, height: 420, calls, getContext: () => context, addEventListener() {}};
}
const scope = {window: {}, document: {createElement: canvas}, Map, Set};
vm.runInNewContext(fs.readFileSync('dist/assets/js/block-preview.js', 'utf8'), scope);
const output = canvas();
const preview = new scope.window.TextureBlockPreview(output, {});
const base = {width:16,height:16};
const atlas = {width:32,height:32};
const front = {name:'south',n:[0,0,1],u:[1,0,0],v:[0,-1,0],shade:1};
function draws(canvas) {
    return canvas.calls.flatMap(call => call[0].calls ? draws(call[0]) : [call]);
}
function tile(occupied, face=front, position=[0,0,0]) {
    preview.cache.clear();
    return draws(preview.faceTexture(face, position, new Set(occupied)));
}
preview.material = {layers:[{kind:'standard',slots:{overlay_texture:base,overlay_connected:atlas}}]};
assert.equal(tile(['0,0,0']).filter(c=>c[0]===atlas).length,0,'An isolated block never uses connected atlas regions');
const pair = tile(['0,0,0','1,0,0']).filter(c=>c[0]===atlas);
assert.equal(pair.length,2,'A right neighbor affects only two quadrants');
assert.deepEqual(Array.from(pair[0].slice(1,5)),[8,16,8,8],'A horizontal join uses the vertical-border atlas tile');
const column=tile(['0,0,0','0,1,0']).filter(c=>c[0]===atlas);
assert.deepEqual(Array.from(column[0].slice(1,5)),[16,0,8,8],'A vertical join uses the horizontal-border atlas tile');
const wall=[];
for(let x=-1;x<=1;x++) for(let y=-1;y<=1;y++) wall.push(`${x},${y},0`);
assert.deepEqual(Array.from(tile(wall).find(c=>c[0]===atlas).slice(1,5)),[0,0,8,8]);
assert.deepEqual(Array.from(tile(wall.filter(p=>p!=='-1,1,0')).find(c=>c[0]===atlas).slice(1,5)),[16,16,8,8],'Missing diagonal retains an inner corner');
preview.material={layers:[{kind:'multiblock_2x2',slots:{overlay_2x2:atlas},connectedFaces:['all']}]};
const north={...front,name:'north',u:[-1,0,0],n:[0,0,-1]};
const multiblock=tile(['-1,0,0'],north,[-1,0,0]);
assert.deepEqual(Array.from(multiblock[0].slice(1,5)),[16,16,16,16],'Negative coordinates wrap; atlas selection uses world coordinates');
const foreground={width:16,height:16};
preview.material={layers:[{kind:'plain',slots:{all:base}},{kind:'plain',slots:{all:foreground}}]};
assert.deepEqual(tile(['0,0,0']).map(c=>c[0]),[base,foreground],'Layer order stays background then foreground');
preview.material={kind:'plain',slots:{all:base}};
preview.setShape('single'); assert.equal(output.calls.length,3);
preview.setShape('row'); assert.equal(output.calls.length,7);
preview.setShape('wall'); assert.equal(output.calls.length,15);
preview.clear(); assert.equal(output.calls.length,0);
console.log('CTM orientation, inner corners, world-coordinate atlases, layer order, and hidden faces passed.');
