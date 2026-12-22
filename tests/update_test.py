"""Run with python3 tests/update_test.py on the operations host or under WSL."""
import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('updater', Path(__file__).parents[1]/'operations/update.py')
u = importlib.util.module_from_spec(spec)
spec.loader.exec_module(u)


class DrainTest(unittest.TestCase):
    def wait(self, change):
        self.t = 0

        def advance(step):
            self.t += step

        def report():
            s = dict(at=self.t*1000, frozen=False, closed=True, players=0, busy=0,
                     version='a', world='b', emptySince=0, tick=700, saved=685,
                     water=dict(solvers=[dict(completed=int(self.t))]))
            change(s)
            return s

        with patch.object(u, 'status', report), patch.object(u.time, 'sleep', advance), \
                patch.object(u.time, 'monotonic', lambda: self.t):
            return u.await_checkpoint(0, 'a', 'b')

    def test_progress_extends_old_eight_second_deadline(self):
        def slow(s):
            if self.t > 36:
                s.update(frozen=True, saved=700)
        self.assertEqual(self.wait(slow)['saved'], 700)

    def test_failure_returns_without_indefinite_outage(self):
        with self.assertRaisesRegex(RuntimeError, 'No progress'):
            self.wait(lambda s: s.update(water=dict(solvers=[])))
        self.assertLess(self.t, 31)
        with self.assertRaisesRegex(RuntimeError, 'deadline'):
            self.wait(lambda s: None)

    def test_wrong_world_join_and_uncommitted_saves(self):
        for update in [dict(world='x'), dict(players=1), dict(emptySince=1),
                       dict(frozen=True), dict(version='x')]:
            with self.assertRaises(RuntimeError):
                self.wait(lambda s: s.update(update))

    def test_rejoin_restarts_idle_grace(self):
        self.assertFalse(u.idle(dict(players=1, busy=0, emptySince=0), 80000))
        self.assertFalse(u.idle(dict(players=0, busy=0, emptySince=20001), 80000))
        self.assertTrue(u.idle(dict(players=0, busy=0, emptySince=20000), 80000))


if __name__ == '__main__':
    unittest.main()
