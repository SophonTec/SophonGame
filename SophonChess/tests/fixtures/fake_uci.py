#!/usr/bin/env python3
"""Synthetic protocol peer for bounded lifecycle tests; never a product engine."""
import os
import sys
import threading

stop = threading.Event()
thread = None
position = ''

def search(duration):
    stop.wait(duration)
    print('info depth 1 score cp 12 pv a1a2', flush=True)
    print('bestmove a1a2', flush=True)

for line in sys.stdin:
    line = line.strip()
    if line == 'uci':
        print('id name synthetic-uci', flush=True)
        for name in ['Threads', 'Hash', 'MultiPV', 'Skill Level']:
            print(f'option name {name} type spin default 1 min 0 max 256', flush=True)
        print('option name UCI_LimitStrength type check default false', flush=True)
        print('option name UCI_Elo type spin default 1320 min 1320 max 3190', flush=True)
        print('uciok', flush=True)
    elif line == 'isready':
        print('readyok', flush=True)
    elif line.startswith('position '):
        position = line
    elif line.startswith('go '):
        if 'crash' in position:
            os._exit(2)
        stop.clear()
        thread = threading.Thread(target=search, args=(1 if 'slow' in position else .02,))
        thread.start()
    elif line == 'stop':
        stop.set()
        if thread:
            thread.join()
    elif line == 'quit':
        stop.set()
        break
