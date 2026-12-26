import * as THREE from 'three';

// Work in car coordinates after normalization. Keep shared source buffers intact.
export function rigCar(group, spec) {
  const buckets = new Map();
  group.traverse(o => {
    const tag = o.userData.motion;
    if (!tag || !o.isMesh || o.isSkinnedMesh) return;
    const box = new THREE.Box3().setFromObject(o, true);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    let key = tag;
    if (tag === 'wheel') {
      if (Math.abs(c.x)<0.6 || Math.abs(c.z)<0.45 || c.y>0.7) return;
      key += Math.sign(c.x)+':'+Math.sign(c.z);
    }
    if (!buckets.has(key)) buckets.set(key,{tag,box:new THREE.Box3(),parts:[]});
    const b=buckets.get(key);
    b.parts.push(o);
    b.box.union(box);
  });
  const wheels=[], doors=[];
  let steering;
  for (const {tag,box,parts} of buckets.values()) {
    const center=box.getCenter(new THREE.Vector3());
    const size=box.getSize(new THREE.Vector3());
    const pivot=new THREE.Group();
    pivot.name='pivot_'+tag;
    if(tag==='wheel'){
      if(size.y<0.4 || size.y>1.1 || size.z>0.6) continue;
      wheels.push({pivot,r:size.y/2,front:center.x>0});
    } else if(tag==='steer'){
      if(size.z>0.65) continue;
      steering=pivot;
    } else {
      const rearHinge=spec.id==='ghost' && tag.startsWith('r');
      center.x=rearHinge?box.min.x:box.max.x;
      center.z=Math.sign(center.z)*Math.min(Math.abs(center.z),spec.W*0.46);
      doors.push({pivot,sign:Math.sign(center.z)*(rearHinge?-1:1)});
    }
    pivot.position.copy(center);
    group.add(pivot);
    pivot.updateMatrixWorld(true);
    const inv=pivot.matrixWorld.clone().invert();
    for(const o of parts){
      o.matrix.multiplyMatrices(inv,o.matrixWorld);
      pivot.add(o);
      o.matrixWorldNeedsUpdate=true;
    }
  }
  if(!buckets.size) return;
  let open=0, angle=0;
  const axis=new THREE.Vector3(-1,0.38,0).normalize();
  return {
    get angle(){ return angle; },
    doors:doors.length, wheels:wheels.length, steering:!!steering,
    drive(distance,angle,rear=distance){
      for(const {pivot,r,front} of wheels){
        pivot.rotation.y=front?angle:0;
        pivot.rotation.z=(pivot.rotation.z-(front?distance:rear)/r)%(2*Math.PI);
      }
      steering?.quaternion.setFromAxisAngle(axis,angle*12);
    },
    display(dt,target){
      if(open===target) return false;
      open+=Math.sign(target-open)*Math.min(Math.abs(target-open),dt*1.4);
      angle=open*open*(3-2*open)*0.94;
      for(const {pivot,sign} of doors) pivot.rotation.y=sign*angle;
      return true;
    }
  };
}
