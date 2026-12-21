import os
import sys
from typing import List


def small(x: int) -> int:
    return x * 2


def large_function(data: List[int]) -> float:
    # line 11
    step1 = [x for x in data if x > 0]
    step2 = [x * 2 for x in step1]
    step3 = sum(step2)
    step4 = step3 / len(step1) if step1 else 0
    step5 = round(step4)
    step6 = str(step5)
    step7 = step6.zfill(10)
    step8 = step7[::-1]
    step9 = int(step8)
    step10 = step9 % 100
    # line 22
    step11 = step10 + 1
    step12 = step11 * 3
    step13 = step12 - 7
    step14 = step13 / 2
    step15 = abs(step14)
    step16 = step15 + step10
    step17 = step16 * step11
    step18 = step17 - step12
    step19 = step18 + step13
    step20 = step19 / step14 if step14 else 0
    # line 33
    step21 = step20 + step15
    step22 = step21 * step16
    step23 = step22 - step17
    step24 = step23 + step18
    step25 = step24 / step19 if step19 else 0
    step26 = step25 + step20
    step27 = step26 * step21
    step28 = step27 - step22
    step29 = step28 + step23
    step30 = step29 / step24 if step24 else 0
    # line 44
    step31 = step30 + step25
    step32 = step31 * step26
    step33 = step32 - step27
    step34 = step33 + step28
    step35 = step34 / step29 if step29 else 0
    step36 = step35 + step30
    step37 = step36 * step31
    step38 = step37 - step32
    step39 = step38 + step33
    step40 = step39 / step34 if step34 else 0
    # line 55
    step41 = step40 + step35
    step42 = step41 * step36
    step43 = step42 - step37
    step44 = step43 + step38
    step45 = step44 / step39 if step39 else 0
    step46 = step45 + step40
    step47 = step46 * step41
    step48 = step47 - step42
    step49 = step48 + step43
    step50 = step49 / step44 if step44 else 0
    # line 66
    step51 = step50 + step45
    step52 = step51 * step46
    step53 = step52 - step47
    step54 = step53 + step48
    step55 = step54 / step49 if step49 else 0
    return step55


class MyService:
    def __init__(self, name: str):
        self.name = name

    def greet(self) -> str:
        return f"Hello from {self.name}"
