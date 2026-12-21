import { readFileSync } from 'fs';
import path from 'path';

export function small(x) {
  return x * 2;
}

export function largeFunction(data) {
  // line 9
  const step1 = data.filter((x) => x > 0);
  const step2 = step1.map((x) => x * 2);
  const step3 = step2.reduce((a, b) => a + b, 0);
  const step4 = step3 / step1.length;
  const step5 = Math.round(step4);
  const step6 = step5.toString();
  const step7 = step6.padStart(10, '0');
  const step8 = step7.split('').reverse().join('');
  const step9 = parseInt(step8, 10);
  const step10 = step9 % 100;
  // line 20
  const step11 = step10 + 1;
  const step12 = step11 * 3;
  const step13 = step12 - 7;
  const step14 = step13 / 2;
  const step15 = Math.abs(step14);
  const step16 = step15 + step10;
  const step17 = step16 * step11;
  const step18 = step17 - step12;
  const step19 = step18 + step13;
  const step20 = step19 / step14;
  // line 30
  const step21 = step20 + step15;
  const step22 = step21 * step16;
  const step23 = step22 - step17;
  const step24 = step23 + step18;
  const step25 = step24 / step19;
  const step26 = step25 + step20;
  const step27 = step26 * step21;
  const step28 = step27 - step22;
  const step29 = step28 + step23;
  const step30 = step29 / step24;
  // line 40
  const step31 = step30 + step25;
  const step32 = step31 * step26;
  const step33 = step32 - step27;
  const step34 = step33 + step28;
  const step35 = step34 / step29;
  const step36 = step35 + step30;
  const step37 = step36 * step31;
  const step38 = step37 - step32;
  const step39 = step38 + step33;
  const step40 = step39 / step34;
  // line 50
  const step41 = step40 + step35;
  const step42 = step41 * step36;
  const step43 = step42 - step37;
  const step44 = step43 + step38;
  const step45 = step44 / step39;
  const step46 = step45 + step40;
  const step47 = step46 * step41;
  const step48 = step47 - step42;
  const step49 = step48 + step43;
  const step50 = step49 / step44;
  // line 60
  const step51 = step50 + step45;
  const step52 = step51 * step46;
  const step53 = step52 - step47;
  const step54 = step53 + step48;
  const step55 = step54 / step49;
  return step55;
}

export class MyService {
  constructor(name) {
    this.name = name;
  }

  greet() {
    return `Hello from ${this.name}`;
  }
}
