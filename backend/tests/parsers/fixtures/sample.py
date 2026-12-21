import os
from pathlib import Path
from collections import defaultdict


def greet(name: str) -> str:
    return f"Hello, {name}"


async def fetch_data(url: str):
    pass


class Calculator:
    def multiply(self, a, b):
        return a * b

    @staticmethod
    def add(a, b):
        return a + b
