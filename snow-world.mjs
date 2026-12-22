import {makeLayout} from './src/shared/layout.js';
import {createSolid} from './src/shared/snow-collision.mjs';

export const solid=createSolid(makeLayout(),[],[]);
