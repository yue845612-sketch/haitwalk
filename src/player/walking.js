// All gameplay-independent distances are metres in the campus east/north plane.
export const EYE_HEIGHT = 1.68;
export const WALK_SPEED = 1.45;
export const FAST_SPEED = 3.2;

function ringData(points) {
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const [e, n] of points) {
    left = Math.min(left, e); right = Math.max(right, e);
    bottom = Math.min(bottom, n); top = Math.max(top, n);
  }
  return { points, left, right, bottom, top };
}

function insideRing(ring, e, n) {
  if (e < ring.left || e > ring.right || n < ring.bottom || n > ring.top) return false;
  let inside = false;
  const points = ring.points;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [u, v] = points[i];
    if ((y > n) !== (v > n) && e < x + (u - x) * (n - y) / (v - y)) inside = !inside;
  }
  return inside;
}

function insidePolygon(rings, e, n) {
  if (!insideRing(rings[0], e, n)) return false;
  for (let i = 1; i < rings.length; i++) if (insideRing(rings[i], e, n)) return false;
  return true;
}

export function createWalker(data) {
  const region = data.allowed.map(poly => poly.map(ringData));
  const cells = new Map(), cellSize = 12;
  const cell = n => Math.floor(n / cellSize);
  function spatialIndex(records) {
    const grid = new Map();
    for (const item of records) {
      const entry = { ...item, rings: item.rings.map(ringData) };
      const {left,right,bottom,top} = entry.rings[0];
      for (let x=cell(left); x<=cell(right); x++) for (let y=cell(bottom); y<=cell(top); y++) {
        const key=x+','+y;
        if (!grid.has(key)) grid.set(key,[]);
        grid.get(key).push(entry);
      }
    }
    return grid;
  }
  const floors = spatialIndex(data.floors), guards = spatialIndex(data.guards || []);
  const groundOpenings = spatialIndex((data.groundOpenings || []).map(rings => ({rings})));
  for (const polygon of data.allowed) for (const ring of polygon) {
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = ring[i - 1], [u, v] = ring[i];
      const edge = { x, y, dx: u - x, dy: v - y };
      for (let a = cell(Math.min(x, u)); a <= cell(Math.max(x, u)); a++) {
        for (let b = cell(Math.min(y, v)); b <= cell(Math.max(y, v)); b++) {
          const key = a + ',' + b;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(edge);
        }
      }
    }
  }
  const state = { e: 0, n: 0, h: 0, distance: 0 };
  function canStand(e, n) { return region.some(poly => insidePolygon(poly, e, n)); }
  function support(e, n, previous, checkGuards = true) {
    const key=cell(e)+','+cell(n);
    const surfaces=[];
    // At a shared plan coordinate the ground, a stair flight and several upper
    // landings can coexist. Choose the reachable height from the previous step.
    const cut=(groundOpenings.get(key) || []).some(hole=>insidePolygon(hole.rings,e,n));
    // The follow camera can sample several metres ahead on one continuous ramp.
    const maxStep=cut && !checkGuards ? Infinity : .255;
    let best=!cut && Math.abs(data.ground-previous)<=maxStep ? data.ground : -Infinity;
    for (const face of floors.get(key) || []) {
      if (!insidePolygon(face.rings,e,n)) continue;
      const z=face.plane ? face.plane[0]*e+face.plane[1]*n+face.plane[2] : face.h;
      if (face.bottom!==undefined) surfaces.push([z,face.bottom]);
      if (Math.abs(z-previous)<=maxStep && z>best) best=z;
    }
    if (!Number.isFinite(best)) return null;
    for (const [top,bottom] of surfaces) {
      if (top>best+maxStep && bottom<best+EYE_HEIGHT+.06) return null;
    }
    if (checkGuards) for (const guard of guards.get(key) || []) {
      if (guard.top>best+.085 && guard.bottom<best+EYE_HEIGHT+.06 && insidePolygon(guard.rings,e,n)) return null;
    }
    return best;
  }
  function heightAt(e, n) {
    return support(e,n,state.h,false) ?? data.ground;
  }
  function teleport(stop) {
    const [e, n] = stop.en;
    const h=support(e,n,stop.height ?? data.ground);
    if (!canStand(e, n) || h===null) throw Error('目的地超出可步行范围：' + stop.name);
    state.e = e; state.n = n; state.h = h;
  }

  // Sweep the centre against outlines already inset by the person's radius.
  // Checking the entire segment also catches thin corners with clear endpoints.
  function firstHit(e, n, de, dn) {
    let hit = null;
    for (let i = cell(Math.min(e, e+de)); i <= cell(Math.max(e, e+de)); i++) {
      for (let j = cell(Math.min(n, n+dn)); j <= cell(Math.max(n, n+dn)); j++) {
        const edges = cells.get(i + ',' + j);
        if (!edges) continue;
        for (const edge of edges) {
          const d = de*edge.dy - dn*edge.dx;
          if (Math.abs(d) < 1e-12) continue;
          const x = edge.x-e, y = edge.y-n;
          const t = (x*edge.dy - y*edge.dx) / d;
          const u = (x*dn - y*de) / d;
          if (u >= 0 && u <= 1 && t >= 0 && t <= 1 && (!hit || t < hit.t)) hit = { t, edge };
        }
      }
    }
    return hit;
  }
  function step(de, dn) {
    // One more sweep on contact lets the person slide along a wall without cutting a corner.
    for (let pass = 0; pass < 2 && Math.hypot(de, dn) > 1e-8; pass++) {
      const hit = firstHit(state.e, state.n, de, dn);
      const fraction = hit ? Math.max(0, hit.t - .0001 / Math.hypot(de, dn)) : 1;
      let e = state.e + de*fraction, n = state.n + dn*fraction;
      let h = support(e,n,state.h);
      if (h===null && Math.abs(de)>1e-7 && Math.abs(dn)>1e-7) {
        // Keep the component parallel to a guarded or raised edge when possible.
        if (!firstHit(state.e,state.n,e-state.e,0) && support(e,state.n,state.h)!==null) {
          n=state.n;
        } else if (!firstHit(state.e,state.n,0,n-state.n)) {
          e=state.e;
        }
        h=support(e,n,state.h);
      }
      if (h===null || !canStand(e, n)) break;
      state.distance += Math.hypot(e - state.e, n - state.n);
      state.e = e; state.n = n; state.h = h;
      if (!hit) break;
      const { dx, dy } = hit.edge;
      const slide = (1-hit.t)*(de*dx + dn*dy)/(dx*dx + dy*dy);
      de = dx*slide; dn = dy*slide;
    }
  }
  function move(ahead, across, fast, seconds, yaw) {
    const norm = Math.hypot(ahead, across);
    if (norm === 0 || seconds <= 0) return;
    const distance = seconds * (fast ? FAST_SPEED : WALK_SPEED);
    const steps = Math.max(1, Math.ceil(distance / .12));
    const scale = distance / (norm * steps);
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const de = (-sin*ahead + cos*across)*scale, dn = (cos*ahead + sin*across)*scale;
    for (let i = 0; i < steps; i++) step(de, dn);
  }
  teleport(data.stops[0]);

  function ceilingAt(e,n,h){
    const key=cell(e)+','+cell(n);
    let top=Infinity;
    for(const layer of [floors,guards])for(const item of layer.get(key)||[]){
      if(item.bottom>h+1.70&&item.bottom<top&&insidePolygon(item.rings,e,n))top=item.bottom;
    }
    return top;
  }
  return { state, teleport, move, canStand, heightAt, ceilingAt };
}
