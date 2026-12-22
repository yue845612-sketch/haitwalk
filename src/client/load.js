import {launchCampus} from './app.js';

launchCampus().catch(error => {
  console.error(error);
  document.querySelector('#loading span').textContent =
    '启动失败，请确认浏览器支持 WebGL 2 并开启硬件加速。详情见控制台。';
});
