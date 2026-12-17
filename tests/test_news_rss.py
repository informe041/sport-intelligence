import unittest
from datetime import datetime, UTC
from intelligence.news import rss_payload, links

class TestNewsRSS(unittest.TestCase):
    def test_matching_dated_headline(self):
        xml=b'<rss><channel><item><title>Mavericks injury update</title><link>https://www.cbssports.com/nba/news/example/</link><pubDate>Thu, 17 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>'
        now=datetime(2026,12,17,13,tzinfo=UTC)
        cards=[dict(id="1",home="Philadelphia 76ers",away="Dallas Mavericks",tip="2026-12-18T00:00:00Z")]
        self.assertEqual(links(rss_payload(xml),cards,now)[0]["matches"][0]["id"],"1")
    def test_reject_unsafe_xml(self):
        with self.assertRaises(ValueError):rss_payload(b'<!DOCTYPE rss><rss/>')

    def test_excludes_promotions_unrelated_and_far_future(self):
        now=datetime(2026,12,17,13,tzinfo=UTC)
        cards=[dict(id="1",home="Philadelphia 76ers",away="Dallas Mavericks",tip="2026-12-18T00:00:00Z"),
               dict(id="2",home="Dallas Mavericks",away="Indiana Pacers",tip="2026-12-20T00:00:00Z")]
        articles=[dict(url="  https://www.cbssports.com/nba/news/medical/  ",title="Mavericks injury update",seendate="20261217T120000Z"),
                  dict(url="https://www.cbssports.com/prediction/news/promo/",title="Mavericks injury update and NBA picks",seendate="20261217T120000Z"),
                  dict(url="https://www.cbssports.com/nba/news/recap/",title="Mavericks beat Pacers",seendate="20261217T120000Z")]
        rows=links({"articles":articles},cards,now)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["url"],"https://www.cbssports.com/nba/news/medical/")
        self.assertEqual([m["id"] for m in rows[0]["matches"]],["1"])
        self.assertNotIn("title",rows[0])
