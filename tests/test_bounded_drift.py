import unittest
from unittest.mock import patch
import collector
from pipeline.source_quality import drift_allowance, verify_pages
from analytics import absence_changes


def response(ids, total):
    return {"data":{"searchObjects":{"body":{"pagination":{"totalCount":total},
        "results":[{"uuid":str(i),"createdAt":f"{i:06d}"} for i in ids]}}}}


class Session:
    def accept_tolerant_source_scan(self, agency, observations, head_probe, extra_totals):
        self.pages = observations
        self.pages[-1]["head_probe"] = head_probe
        self.pages[-1]["extra_totals"] = extra_totals


class BoundedDriftTests(unittest.TestCase):
    def scan(self, replies):
        s = Session()
        with patch.object(collector.C, "PAGE_SIZE", 30), patch.object(collector, "sleep_between"), patch.object(collector, "gql", side_effect=iter(replies)):
            rows = collector.fetch_agency_listings(s, "a")
        return rows, verify_pages(s.pages, ["a"], 30)["a"]

    def test_allowance(self):
        self.assertEqual([drift_allowance(n) for n in [58, 99, 100, 999, 1000, 1668]], [0,0,1,9,10,10])

    def test_shrink_during_scan(self):
        rows, quality = self.scan([response(range(30),121), response(range(31,61),120),
            response(range(61,91),120), response(range(91,121),120), response([],120),
            response(range(1,31),120)])
        self.assertEqual(len(rows),120)
        self.assertEqual(quality["quality"],"bounded_drift")
        self.assertEqual(quality["min_reported"],120)

    def test_overlap_deduplicated(self):
        rows, quality = self.scan([response(range(30),120), response(range(29,59),121),
            response(range(59,89),121), response(range(89,119),121), response([119],121),
            response(range(30),121)])
        self.assertEqual(len(rows),120)
        self.assertEqual(quality["duplicate_rows"],1)

    def test_missing_page_rejected(self):
        with self.assertRaises(collector.SourcePaginationChanged):
            self.scan([response(range(30),120),response([],120)]*3)

    def test_excessive_drift_rejected(self):
        with self.assertRaisesRegex(collector.SourcePaginationChanged,"drift exceeds"):
            self.scan([response(range(30),120),response(range(30,60),118)]*3)

    def test_repeated_full_page_rejected(self):
        with self.assertRaisesRegex(collector.SourcePaginationChanged,"Repeated entire"):
            self.scan([response(range(30),120),response(range(30),120),
                       response(range(60,90),120),response(range(90,120),120),
                       response(range(30),120)]*3)

    def test_absence_requires_two_successes_and_return_cancels(self):
        prev = {"a":{"uuid":"a"},"b":{"uuid":"b"}}
        pending, confirmed = absence_changes(prev, {}, {})
        self.assertFalse(confirmed)
        pending, confirmed = absence_changes({}, {"a":prev["a"]}, pending)
        self.assertEqual(set(confirmed), {"b"})
        self.assertFalse(pending)

    def test_live_sized_continuous_count_drift(self):
        totals=[1668,1669,1670,1669]*14
        replies=[response(range(i*30,min(i*30+30,n)),n) for i,n in enumerate(totals)]
        replies.append(response(range(30),1669))
        rows,quality=self.scan(replies)
        self.assertEqual(len(rows),1669)
        self.assertEqual(quality["allowance"],10)
        self.assertEqual(quality["quality"],"bounded_drift")

    def test_source_block_is_not_tolerated(self):
        class Blocked(BaseException):
            pass
        with self.assertRaises(Blocked):
            self.scan([response(range(30),120),Blocked("HTTP 429")])
