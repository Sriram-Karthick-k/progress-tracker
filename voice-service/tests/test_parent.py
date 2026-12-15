"""T099: the service exits by itself when the Next.js server that started it is gone."""
from __future__ import annotations

import subprocess
import sys
import threading
import time

import main


class FakeServer:
    should_exit = False


def test_the_watcher_asks_the_server_to_stop_when_the_parent_exits():
    parent = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(0.6)"])
    server = FakeServer()
    t = threading.Thread(target=main.watch_parent, args=(parent.pid, server, 0.1), daemon=True)
    t.start()
    time.sleep(0.2)
    assert server.should_exit is False  # the parent is still alive
    parent.wait(timeout=5)
    t.join(timeout=3)
    assert server.should_exit is True


def test_the_watcher_stops_watching_when_the_server_is_already_stopping():
    server = FakeServer()
    server.should_exit = True
    main.watch_parent(999_999_999, server, 0.01)  # returns at once, nothing to do
