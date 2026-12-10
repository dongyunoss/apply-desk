#!/usr/bin/env python3
"""공고 찾기가 세 사이트를 받지 못할 때 대신 쓸 인턴 공고를 사람인, 잡코리아, 링커리어에서 모아 src/postings/collected.json에 쓴다.

Claude Code 세션(클라우드 VM)에서 돌린다. 세 사이트의 주소가 그 세션의 네트워크 설정에 허용되어 있어야 한다.

    python3 scripts/collect-postings.py

- 사이트에 부담을 주지 않게 요청은 1.5초 넘게 띄워 60번 안팎만 보낸다.
- 공고의 주소, 회사, 제목, 마감일만 담는다. 공고 본문은 담지 않는다.
- 분야마다 사이트별로 2개까지 고르고, 고른 공고는 그 공고의 페이지를 열어 마감일을 확인한다.
- 마감이 나흘 안쪽으로 남은 공고는 넣지 않는다. 넣자마자 마감되기 때문이다.
- 제목으로 분야를 가리므로 엉뚱한 공고가 섞일 수 있다. 끝에 나오는 목록을 눈으로 확인한 뒤에 커밋한다.
"""
import html
import json
import re
import subprocess
import sys
import time
import urllib.parse
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
TODAY = datetime.now(KST).date()
EARLIEST_DEADLINE = TODAY + timedelta(days=4)
PER_SITE = 2
OUTPUT = Path(__file__).resolve().parent.parent / 'src' / 'postings' / 'collected.json'
USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

# 분야 이름은 searchPrompt.ts의 CATEGORY_EXAMPLES와 같아야 한다. 값은 (제목에 있어야 하는 말, 있으면 안 되는 말).
CATEGORIES = {
    '개발': (r'개발|엔지니어|developer|engineer|프론트엔드|백엔드',
           r'(상품|사업|콘텐츠|콘텐트|제품|영업|시장|브랜드|연구)\s*개발|연구원|세일즈|sales'),
    '데이터 분석': (r'데이터|data|분석|analyst', None),
    '디자인': (r'디자인|디자이너|design', None),
    '마케팅': (r'마케팅|마케터|marketing', None),
    '기획': (r'기획|전략', None),
    '경영지원': (r'경영지원|인사(?!이트)|총무|재무|회계|\bhr\b', None),
}

requests = 0


def get(url):
    """페이지를 받아 온다. 연결이 끊기면 한 번만 더 해 보고, 그래도 받지 못하면 빈 글을 돌려준다."""
    global requests
    for wait in (1.5, 6):
        requests += 1
        time.sleep(wait)
        done = subprocess.run(
            ['curl', '-s', '-L', '--max-time', '40', '-A', USER_AGENT, '-H', 'Accept-Language: ko-KR,ko', '-w', '\n%{http_code}', url],
            capture_output=True,
        )
        body, _, status = done.stdout.decode('utf-8', errors='replace').rpartition('\n')
        if status == '200':
            return body
        if status != '000':
            break
    print(f'  받지 못함({status}): {url}', file=sys.stderr)
    return ''


def text_of(markup):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', markup))).strip()


def fits(category, title):
    wanted, unwanted = CATEGORIES[category]
    lowered = title.lower()
    return bool(re.search(wanted, lowered)) and not (unwanted and re.search(unwanted, lowered))


def is_intern(title):
    return '인턴' in title or 'intern' in title.lower()


def same_company(name):
    """사이트마다 다르게 적는 회사 이름을 견줄 수 있게 줄인다."""
    return re.sub(r'\(주\)|㈜|주식회사|\s', '', name).lower()


def too_soon(deadline):
    return deadline is not None and deadline < EARLIEST_DEADLINE


# ---------- 사람인 ----------

def saramin_candidates(category):
    query = urllib.parse.quote_plus(f'{category} 인턴')
    page = get(f'https://www.saramin.co.kr/zf_user/search/recruit?searchType=search&searchword={query}')
    for item in page.split('class="item_recruit"')[1:]:
        number = re.search(r'rec_idx=(\d{6,})', item)
        title = re.search(r'<h2 class="job_tit">\s*<a[^>]*title="([^"]*)"', item)
        company = re.search(r'class="corp_name">\s*<a[^>]*>(.*?)</a>', item, re.S)
        if number and title and company:
            yield {
                'url': f'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx={number.group(1)}',
                'company': text_of(company.group(1)),
                'title': text_of(title.group(1)),
            }


def saramin_confirm(posting):
    """공고 페이지의 설명에 적힌 마감일을 읽는다. 읽지 못하면 False."""
    description = re.search(r'<meta name="description" content="([^"]*)"', get(posting['url']))
    closing = re.search(r'마감일:([^,]+)', html.unescape(description.group(1))) if description else None
    if not closing:
        return False
    shown = closing.group(1).strip()
    exact = re.search(r'(\d{4})-(\d{2})-(\d{2})', shown)
    if exact:
        posting['deadline'] = date(*map(int, exact.groups()))
    elif shown in ('채용시', '상시채용'):
        posting['deadline'] = None
    else:
        print(f'  모르는 마감 표기 {shown!r}: {posting["url"]}', file=sys.stderr)
        return False
    return True


# ---------- 잡코리아 ----------

def jobkorea_candidates(category):
    query = urllib.parse.quote_plus(f'{category} 인턴')
    page = get(f'https://www.jobkorea.co.kr/Search/?stext={query}')
    for card in page.split('data-sentry-component="CardJob"')[1:]:
        number = re.search(r'/Recruit/GI_Read/(\d+)', card)
        links = [text_of(link) for link in re.findall(r'<a[^>]*GI_Read[^>]*>(.*?)</a>', card, re.S)]
        titles = [link for link in links if len(link) > 3]
        if number and titles:
            yield {'url': f'https://www.jobkorea.co.kr/Recruit/GI_Read/{number.group(1)}', 'company': '', 'title': titles[0]}


def jobkorea_confirm(posting):
    """공고 페이지에 든 채용 정보(JobPosting)에서 제목, 회사, 마감일을 읽는다."""
    page = get(posting['url'])
    job = None
    for block in re.findall(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', page, re.S):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        for item in data if isinstance(data, list) else [data]:
            if isinstance(item, dict) and item.get('@type') == 'JobPosting':
                job = item
    if job is None:
        return False
    company = (job.get('hiringOrganization') or {}).get('name')
    title = job.get('title')
    if not company or not title or not ('INTERN' in str(job.get('employmentType')) or is_intern(title)):
        return False
    shown = re.search(r'마감일\s*:\s*([^"<,]+)', page)
    shown = shown.group(1).strip() if shown else ''
    exact = re.search(r'(\d{4})\.(\d{1,2})\.(\d{1,2})', shown)
    if exact:
        posting['deadline'] = date(*map(int, exact.groups()))
    elif '상시' in shown or '채용시' in shown:
        posting['deadline'] = None
    else:
        print(f'  모르는 마감 표기 {shown!r}: {posting["url"]}', file=sys.stderr)
        return False
    posting['company'] = text_of(company)
    posting['title'] = text_of(title)
    return True


# ---------- 링커리어 ----------

def linkareer_interns():
    """인턴 목록 페이지에 든 데이터에서 공고를 읽는다. 분야 구분 없이 최근 공고가 나온다."""
    found = {}
    for number in (1, 2, 3):
        page = get(f'https://linkareer.com/list/intern?page={number}')
        data = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
        if not data:
            continue
        state = json.loads(data.group(1))['props']['pageProps'].get('__APOLLO_STATE__', {})
        for key, activity in state.items():
            if not key.startswith('Activity:') or not activity.get('title') or not activity.get('recruitCloseAt'):
                continue
            if 'INTERN' not in (activity.get('jobTypes') or []):
                continue
            closes = datetime.fromtimestamp(activity['recruitCloseAt'] / 1000, KST).date()
            url = f"https://linkareer.com/activity/{activity['id']}"
            found[url] = {
                'url': url,
                'company': text_of(activity.get('organizationName') or ''),
                'title': text_of(activity['title']),
                # 접수가 끝나는 날. 채용하면 마감하는 공고(ASAP)는 마감일이 따로 없다.
                'closes': closes,
                'deadline': None if activity.get('recruitType') == 'ASAP' else closes,
            }
    return list(found.values())


def linkareer_confirm(posting):
    """공고 페이지가 열리고 제목이 같은지 본다."""
    title = re.search(r'<title[^>]*>([^<]*)', get(posting['url']))
    return bool(title) and html.unescape(title.group(1)).strip().startswith(posting['title'][:20])


# ---------- 고르기 ----------

def main():
    picked = []
    interns = linkareer_interns()
    print(f'링커리어 인턴 공고 {len(interns)}개', file=sys.stderr)

    for category in CATEGORIES:
        companies = set()

        def choose(site, candidates, confirm):
            count = 0
            for posting in candidates:
                if count >= PER_SITE:
                    break
                if not is_intern(posting['title']) or not fits(category, posting['title']):
                    continue
                if any(posting['url'] == other['url'] for other in picked):
                    continue
                if posting['company'] and same_company(posting['company']) in companies:
                    continue
                if not confirm(posting) or not posting['company'] or too_soon(posting.get('deadline')):
                    continue
                if same_company(posting['company']) in companies or not fits(category, posting['title']):
                    continue
                companies.add(same_company(posting['company']))
                picked.append({'category': category, 'site': site, **posting})
                count += 1

        choose('사람인', saramin_candidates(category), saramin_confirm)
        choose('잡코리아', jobkorea_candidates(category), jobkorea_confirm)
        open_interns = [posting for posting in interns if posting['closes'] >= EARLIEST_DEADLINE]
        choose('링커리어', open_interns, linkareer_confirm)

    postings = [
        {
            'category': posting['category'],
            'url': posting['url'],
            'company': posting['company'],
            'title': posting['title'],
            'deadline': posting['deadline'].isoformat() if posting['deadline'] else None,
            'fields': [],
        }
        for posting in picked
    ]
    OUTPUT.write_text(json.dumps({'collectedAt': TODAY.isoformat(), 'postings': postings}, ensure_ascii=False, indent=2) + '\n')

    for posting in picked:
        print(f"[{posting['category']}] {posting['site']} | {posting['company']} | {posting['title']} | {posting['deadline'] or '마감일 없음'}")
    print(f'요청 {requests}번, 공고 {len(postings)}개를 {OUTPUT.name}에 썼습니다.', file=sys.stderr)


if __name__ == '__main__':
    main()
