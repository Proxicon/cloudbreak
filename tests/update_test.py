"""Run with python3 tests/update_test.py on the operations host or under WSL."""
import importlib.util
import json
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

    def test_flush_waits_for_a_fresh_durable_report(self):
        def flush(s):
            if 1 < self.t < 9:
                raise u.StaleHeartbeat('Server status stale')
            if self.t >= 9:
                s.update(frozen=True, saved=700)
        self.assertEqual(self.wait(flush)['saved'], 700)
        self.assertGreaterEqual(self.t, 9)

    def test_lost_heartbeat_and_no_progress_stay_bounded(self):
        def stalled(s):
            s.update(water=dict(solvers=[]))
            if self.t >= pause:
                raise u.StaleHeartbeat('Server status stale')
        pause = 1
        with self.assertRaises(u.StaleHeartbeat):
            self.wait(stalled)
        self.assertLess(self.t, 12)
        pause = 27
        with self.assertRaisesRegex(RuntimeError, 'No progress'):
            self.wait(stalled)
        self.assertLess(self.t, 31)

    def test_only_old_heartbeats_are_retryable(self):
        with patch.object(u.time, 'time', return_value=10), patch.object(Path, 'read_text') as read:
            read.return_value = json.dumps(dict(at=5000, failed=False, frozen=True))
            with self.assertRaises(u.StaleHeartbeat):
                u.status()
            for invalid in (dict(at=5000, failed=True), dict(at=15000, failed=False)):
                read.return_value = json.dumps(invalid)
                with self.assertRaises(RuntimeError) as failure:
                    u.status()
                self.assertNotIsInstance(failure.exception, u.StaleHeartbeat)


if __name__ == '__main__':
    unittest.main()
