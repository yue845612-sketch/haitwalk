import * as T from 'three';
import {radius,treeRadius} from '../shared/layout.js';
import {beadShader,palette} from './atelier.js';
import {tree,spruceMaterial} from './fir.js';
import {fieldAtlas,coatCampus} from './snowpack.js';
import {makeSnow} from './flurry.js';

// Standalone fixture for exercising the original controls, shaders and networking.
export function makeSquare(scene,renderer,cinema,layout){
  const ground=new T.Group();
  const surface=new T.MeshStandardMaterial({color:0x969da8,roughness:.83});
  surface.name='plaza';
  const tile=new T.Mesh(new T.PlaneGeometry(2*radius,2*radius),surface);
  tile.rotation.x=-Math.PI/2;
  tile.receiveShadow=true;
  tile.userData.campus_id='square';
  ground.add(tile);
  scene.add(ground);

  const atlas=fieldAtlas({map:layout.map,paths:[],pools:[[0,0,13,1],[0,0,4,.65,true]]},true);
  coatCampus(scene,{},cinema,atlas,{});
  const seconds={value:0},height={value:renderer.domElement.height};
  const fir=tree(palette(cinema,atlas),beadShader(cinema,seconds,height),spruceMaterial(cinema),true);
  fir.scale.setScalar(.52);
  fir.userData.campus_id='fir';
  scene.add(fir);
  const roots=[ground,fir];
  const flakes=makeSnow(renderer,scene,cinema,true,roots);

  // Keep the follow camera clear of the tree without indexing every needle.
  const proxy=new T.Mesh(new T.ConeGeometry(treeRadius,9.6,16));
  proxy.position.y=4.8;
  proxy.updateMatrixWorld();
  let amount=1;
  const winter={
    setSnow(value){amount=value;},
    setEvening(){renderer.shadowMap.needsUpdate=true;},
    update(cam,t,animate){
      seconds.value=t;
      height.value=renderer.domElement.height;
      const count=cam.isPerspectiveCamera?amount:0;
      flakes.update(cam,t,count,renderer);
      return !!count && animate;
    }
  };
  return {roots,winter,obstacleMeshes:[proxy]};
}
