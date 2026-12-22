import * as T from 'three';

// World-space plates participate in the depth test. No DOM labels through walls.
export function nameplate(text){
  const canvas=document.createElement('canvas');
  const c=canvas.getContext('2d');
  const font='600 39px "Microsoft YaHei","PingFang SC",sans-serif';
  c.font=font;
  canvas.width=Math.ceil(c.measureText(text).width)+102;canvas.height=84;
  const w=canvas.width;
  c.fillStyle='rgba(13,33,59,0.87)';c.strokeStyle='rgba(255,239,205,.66)';
  c.lineWidth=2.5;c.beginPath();c.roundRect(3,3,w-6,78,39);c.fill();c.stroke();
  c.fillStyle='#ffdf99';c.beginPath();
  for(let i=0;i<8;i++){
    const r=i%2?6:19;
    c.lineTo(42+Math.cos(i*Math.PI/4)*r,42+Math.sin(i*Math.PI/4)*r);
  }
  c.closePath();c.fill();
  c.font=font;c.textBaseline='middle';c.fillStyle='#fffaf0';
  c.fillText(text,72,44);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const material=new T.SpriteMaterial({map,transparent:true,depthTest:true,depthWrite:false,toneMapped:false});
  const sprite=new T.Sprite(material);
  sprite.name=text;sprite.renderOrder=21100;sprite.center.set(.5,0);
  const aspect=w/84;
  return {sprite,aspect,dispose(){
    sprite.removeFromParent();map.dispose();material.dispose();
  }};
}
