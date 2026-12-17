import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoVinyl, type RegisteredPhoto } from '../../server/photoLiveryProjection.ts';

test('photo vinyl is isolated by its mask and frontmost imported surface', () => {
  const width=8,height=8;
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++) data.set([176,178,180,255],i*4);
  const picture:RegisteredPhoto={
    index:1,
    camera:{eye:[0,0,1],right:[1,0,0],up:[0,1,0],forward:[0,0,-1],focal:1,
      cx:.5,cy:.5,aspect:1,medianError:0,inliers:8},
    depth:{width,height,depth:new Float32Array(width*height).fill(1),shape:new Int32Array(width*height).fill(4)},
    photograph:{data,width,height},
    regions:[{surface:'glass',outline:[[.4,.4],[.6,.4],[.6,.6],[.4,.6]],
      colors:['#FCFAF4'],palette:[[252,250,244]],bounds:[.4,.4,.6,.6]}],
  };
  assert.deepEqual(photoVinyl([picture],[0,0,0],4,'glass',.02),[252,250,244,1]);
  assert.equal(photoVinyl([picture],[0,0,0],5,'glass',.02),undefined,'A nearer pane hides other geometry.');
  assert.equal(photoVinyl([picture],[0,0,-.15],4,'glass',.02),undefined,'The obscured pane is outside the visible depth.');
  assert.equal(photoVinyl([picture],[.2,0,0],4,'glass',.02),undefined,'An unmarked photo region must remain unchanged.');
  assert.equal(photoVinyl([picture],[0,0,0],4,'body',.02),undefined);
  data.fill(80);
  assert.equal(photoVinyl([picture],[0,0,0],4,'glass',.02),undefined,'Tinted background must not become white ink.');
  const worse={...picture,camera:{...picture.camera,medianError:.012},
    photograph:{...picture.photograph,data:new Uint8ClampedArray(width*height*4).fill(220)}};
  assert.equal(photoVinyl([picture,worse],[0,0,0],4,'glass',.02),undefined,'A weaker view must not paint the same lettering twice.');
});
