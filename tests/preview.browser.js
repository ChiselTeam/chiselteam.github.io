() => {
    const make = color => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 16;
        const context = canvas.getContext('2d');
        if (color) { context.fillStyle = color; context.fillRect(0,0,16,16); }
        return canvas;
    };
    const front = {name:'south',n:[0,0,1],u:[1,0,0],v:[0,-1,0],shade:1};
    const renderer = Object.create(window.TextureBlockPreview.prototype);
    renderer.cache = new Map();
    renderer.material = {layers:[
        {kind:'plain',slots:{all:make('#ff0000')},shade:false},
        {kind:'plain',slots:{all:make('rgba(0,0,255,.5)')},shade:false}
    ]};
    let result = renderer.faceTexture(front,[0,0,0],new Set(['0,0,0']));
    const pixel = [...result.getContext('2d').getImageData(32,32,1,1).data];
    if (!(pixel[0]>=126 && pixel[0]<=128 && pixel[2]>=127 && pixel[2]<=129 && pixel[3]===255)) throw Error('Layer alpha composition failed: '+pixel);
    renderer.cache.clear();
    renderer.material = {layers:[{kind:'standard',slots:{overlay_texture:make('#ff0000'),overlay_connected:make(null)},shade:false}]};
    const occupied=new Set();
    for(let x=-1;x<=1;x++) for(let y=-1;y<=1;y++) occupied.add(`${x},${y},0`);
    result=renderer.faceTexture(front,[0,0,0],occupied);
    if(result.getContext('2d').getImageData(32,32,1,1).data[3]!==0) throw Error('Unconnected texture leaked through connected transparent quadrants');
    const animation=window.TextureAnimation.parse({width:16,height:32},{animation:{frames:[{index:1,time:3},0],frametime:2}});
    if(animation.frames[0].time!==150 || animation.total!==250) throw Error('Animation timing failed');
    return {layerPixel:pixel,transparentConnectedCenter:'passed',animationTiming:'passed'};
}
