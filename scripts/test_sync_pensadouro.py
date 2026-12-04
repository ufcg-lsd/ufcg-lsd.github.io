import unittest

from sync_pensadouro import parse_feed, short_description, sync_posts


class FakeContentfulClient:
    def __init__(self, existing=None):
        self.entries = existing or {}
        self.created = []
        self.published = []

    def find_entry(self, link):
        return self.entries.get(link)

    def create_entry(self, post):
        self.created.append(post)
        entry = {
            "sys": {"id": f"entry-{len(self.created)}", "version": 1},
        }
        self.entries[post["link"]] = entry
        return entry

    def publish_entry(self, entry_id, version):
        self.published.append((entry_id, version))


class PensadouroSyncTests(unittest.TestCase):
    def test_parse_feed_extracts_summary_and_decodes_entities(self):
        feed = b"""<?xml version="1.0"?>
        <rss><channel><item>
          <title><![CDATA[Post de teste]]></title>
          <description><![CDATA[Resumo com &#225;rea <b>importante</b>.]]></description>
          <link>https://example.com/post</link>
          <pubDate>Mon, 30 Nov 2026 12:00:00 +0000</pubDate>
        </item></channel></rss>"""

        posts = parse_feed(feed)

        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["title"], "Post de teste")
        self.assertEqual(posts[0]["descricaoCurta"], "Resumo com área importante.")
        self.assertEqual(posts[0]["link"], "https://example.com/post")

    def test_parse_feed_only_returns_two_most_recent_posts(self):
        items = []
        for number in range(1, 4):
            items.append(
                f"""<item>
                  <title>Post {number}</title>
                  <description>Resumo {number}</description>
                  <link>https://example.com/{number}</link>
                  <pubDate>Mon, {30 - number} Nov 2026 12:00:00 +0000</pubDate>
                </item>"""
            )
        feed = f"<rss><channel>{''.join(items)}</channel></rss>".encode()

        posts = parse_feed(feed)

        self.assertEqual([post["title"] for post in posts], ["Post 1", "Post 2"])

    def test_parse_feed_sorts_unsorted_items_by_most_recent_pubdate(self):
        feed = b"""<?xml version="1.0"?>
        <rss><channel>
          <item>
            <title>Mais antigo</title>
            <description>Antigo</description>
            <link>https://example.com/old</link>
            <pubDate>Fri, 27 Nov 2026 12:00:00 +0000</pubDate>
          </item>
          <item>
            <title>Segundo mais recente</title>
            <description>Segundo</description>
            <link>https://example.com/second</link>
            <pubDate>Sat, 28 Nov 2026 23:00:00 -0300</pubDate>
          </item>
          <item>
            <title>Mais recente</title>
            <description>Novo</description>
            <link>https://example.com/newest</link>
            <pubDate>Mon, 30 Nov 2026 10:00:00 +0000</pubDate>
          </item>
          <item>
            <title>Quase recente</title>
            <description>Terceiro</description>
            <link>https://example.com/third</link>
            <pubDate>Sat, 28 Nov 2026 12:00:00 +0000</pubDate>
          </item>
        </channel></rss>"""

        posts = parse_feed(feed)

        self.assertEqual(
            [post["title"] for post in posts],
            ["Mais recente", "Segundo mais recente"],
        )

    def test_short_description_respects_contentful_symbol_limit(self):
        self.assertEqual(len(short_description("x" * 300)), 255)
        self.assertTrue(short_description("x" * 300).endswith("..."))

    def test_sync_does_not_duplicate_existing_links(self):
        post = {"title": "Already published", "link": "https://example.com/old"}
        client = FakeContentfulClient(
            {
                post["link"]: {
                    "sys": {"id": "existing", "version": 2, "publishedVersion": 1}
                }
            }
        )

        result = sync_posts([post], client)

        self.assertEqual(result, (0, 0, 1))
        self.assertEqual(client.created, [])
        self.assertEqual(client.published, [])

    def test_sync_creates_and_publishes_new_post(self):
        post = {"title": "New post", "link": "https://example.com/new"}
        client = FakeContentfulClient()

        result = sync_posts([post], client)

        self.assertEqual(result, (1, 0, 0))
        self.assertEqual(client.created, [post])
        self.assertEqual(client.published, [("entry-1", 1)])

    def test_sync_publishes_existing_draft_without_creating_duplicate(self):
        post = {"title": "Existing draft", "link": "https://example.com/draft"}
        client = FakeContentfulClient(
            {post["link"]: {"sys": {"id": "draft", "version": 3}}}
        )

        result = sync_posts([post], client)

        self.assertEqual(result, (0, 1, 0))
        self.assertEqual(client.created, [])
        self.assertEqual(client.published, [("draft", 3)])


if __name__ == "__main__":
    unittest.main()
