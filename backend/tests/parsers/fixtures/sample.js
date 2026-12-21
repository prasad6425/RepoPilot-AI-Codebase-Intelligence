import fs from 'fs';
import { readFile } from 'fs/promises';
export { readFile };

export default function greet(name) {
  return `Hello, ${name}`;
}

export const add = (a, b) => a + b;

export class Calculator {
  multiply(a, b) {
    return a * b;
  }
}
