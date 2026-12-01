#!/usr/bin/env python3
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from datetime import timezone
from email.utils import parsedate_to_datetime
from html import unescape
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen


FEED_URL = "https://pensadourolsd.substack.com/feed"
CONTENT_TYPE_ID = "news"
LABEL = "Post no Pensadouro LSD"
DESCRIPTION_LIMIT = 255
POSTS_TO_SYNC = 2


class PlainTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)


def plain_text(value):
    parser = PlainTextExtractor()
    parser.feed(unescape(value))
    parser.close()
    text = re.sub(r"\s+", " ", " ".join(parser.parts)).strip()
    return re.sub(r"\s+([.,;:!?])", r"\1", text)


def short_description(value):
    description = plain_text(value)
    if len(description) > DESCRIPTION_LIMIT:
        return description[: DESCRIPTION_LIMIT - 3].rstrip() + "..."
    return description


def element_value(item, name):
    for element in item:
        if element.tag.rsplit("}", 1)[-1] == name:
            return "".join(element.itertext()).strip()
    return ""


def parse_datetime(value):
    date = parsedate_to_datetime(value)
    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)
    return date


def parse_date(value):
    return parse_datetime(value).isoformat()


def parse_feed(xml, limit=POSTS_TO_SYNC):
    root = ET.fromstring(xml)
    entries = []
    seen_links = set()

    for item in root.iter():
        if item.tag.rsplit("}", 1)[-1] != "item":
            continue

        title = plain_text(element_value(item, "title"))
        link = element_value(item, "link")
        date_value = element_value(item, "pubDate")

        if not title or not link or not date_value:
            print("Skipping RSS item with missing title, link, or publication date.", file=sys.stderr)
            continue
        if link in seen_links:
            continue

        try:
            published_at = parse_datetime(date_value)
        except (TypeError, ValueError) as error:
            print(f"Skipping RSS item with invalid publication date: {error}", file=sys.stderr)
            continue

        seen_links.add(link)
        entries.append(
            (
                published_at,
                {
                    "label": LABEL,
                    "title": title,
                    "descricaoCurta": short_description(element_value(item, "description")),
                    "date": published_at.isoformat(),
                    "link": link,
                },
            )
        )

    if not entries:
        raise ValueError("The Pensadouro RSS feed contains no valid posts.")

    entries.sort(key=lambda entry: entry[0], reverse=True)
    return [post for _, post in entries[: max(0, limit)]]


def fetch_feed():
    request = Request(FEED_URL, headers={"User-Agent": "LSD-Pensadouro-Sync/1.0"})
    try:
        with urlopen(request, timeout=20) as response:
            return response.read()
    except (HTTPError, URLError, TimeoutError) as error:
        raise RuntimeError(f"Could not fetch the Pensadouro RSS feed: {error}") from error


class ContentfulClient:
    def __init__(self, space_id, token, environment="master", locale="en-US"):
        self.token = token
        self.locale = locale
        self.base_url = (
            "https://api.contentful.com/spaces/"
            f"{quote(space_id, safe='')}/environments/{quote(environment, safe='')}"
        )

    def request(self, method, path, payload=None, headers=None):
        request_headers = {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.contentful.management.v1+json",
        }
        if headers:
            request_headers.update(headers)

        body = None
        if payload is not None:
            request_headers["Content-Type"] = "application/vnd.contentful.management.v1+json"
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")

        request = Request(
            f"{self.base_url}/{path}",
            data=body,
            headers=request_headers,
            method=method,
        )
        try:
            with urlopen(request, timeout=20) as response:
                response_body = response.read()
        except HTTPError as error:
            raise RuntimeError(
                f"Contentful Management API returned HTTP {error.code} for {method}."
            ) from error
        except (URLError, TimeoutError) as error:
            raise RuntimeError(f"Contentful Management API request failed: {error}") from error

        return json.loads(response_body) if response_body else None

    def find_entry(self, link):
        query = urlencode(
            {
                "content_type": CONTENT_TYPE_ID,
                "fields.link": link,
                "limit": 1,
            }
        )
        result = self.request("GET", f"entries?{query}")
        return result["items"][0] if result.get("items") else None

    def create_entry(self, post):
        fields = {
            name: {self.locale: value}
            for name, value in post.items()
        }
        return self.request(
            "POST",
            "entries",
            payload={"fields": fields},
            headers={"X-Contentful-Content-Type": CONTENT_TYPE_ID},
        )

    def publish_entry(self, entry_id, version):
        self.request(
            "PUT",
            f"entries/{quote(entry_id, safe='')}/published",
            headers={"X-Contentful-Version": str(version)},
        )


def sync_posts(posts, client):
    created = 0
    skipped = 0
    published = 0

    for post in posts:
        existing = client.find_entry(post["link"])
        if existing:
            entry_sys = existing["sys"]
            if not entry_sys.get("publishedVersion"):
                client.publish_entry(entry_sys["id"], entry_sys["version"])
                published += 1
                print(f"Published existing Contentful entry: {post['title']}")
            else:
                skipped += 1
                print(f"Already in Contentful: {post['title']}")
            continue

        entry = client.create_entry(post)
        entry_sys = entry["sys"]
        client.publish_entry(entry_sys["id"], entry_sys["version"])
        created += 1
        print(f"Created and published: {post['title']}")

    return created, published, skipped


def main():
    space_id = os.environ.get("CONTENTFUL_SPACE_ID")
    token = os.environ.get("CONTENTFUL_CMA_TOKEN")
    environment = os.environ.get("CONTENTFUL_ENVIRONMENT", "master")
    locale = os.environ.get("CONTENTFUL_LOCALE", "en-US")

    if not space_id or not token:
        raise RuntimeError("CONTENTFUL_SPACE_ID and CONTENTFUL_CMA_TOKEN must be configured.")

    posts = parse_feed(fetch_feed())
    client = ContentfulClient(space_id, token, environment, locale)
    created, published, skipped = sync_posts(posts, client)
    print(
        f"Synchronization complete: {created} created, "
        f"{published} previously created entries published, {skipped} already published."
    )


if __name__ == "__main__":
    try:
        main()
    except (ET.ParseError, RuntimeError, ValueError) as error:
        print(f"Pensadouro synchronization failed: {error}", file=sys.stderr)
        sys.exit(1)
