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
