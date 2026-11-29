# -*- coding: utf-8 -*-
"""
Сборщик аналитики по объявлениям Этажей в Минск Мире на Realt.by.

Что делает за один прогон:
  1. Проходит все страницы списка каждого агентства (анонимно, с паузами).
  2. Оставляет только объявления Минск Мира.
  3. Добирает текущие просмотры по всем uuid.
  4. Для новых объявлений один раз восстанавливает историю просмотров по дням.
  5. Пишет: сырой снимок (архив), строки в snapshots.csv, реестр seen.
  6. Формирует короткий текстовый отчёт.

Запускается без аргументов: python collector.py
Авторизация НЕ используется — только публичные анонимные запросы.
"""

import os
import csv
import json
import time
import random
import datetime as dt

import requests

import config as C
import queries as Q
from pipeline.source_quality import drift_allowance, verify_tolerant_pages


# ----------------------------- вспомогательное -----------------------------

def now_utc():
    return dt.datetime.now(dt.timezone.utc)


def today_str():
    return now_utc().strftime("%Y-%m-%d")


def ensure_dirs():
    for d in (C.DATA_DIR, C.RAW_DIR, C.REPORTS_DIR):
        os.makedirs(d, exist_ok=True)


def sleep_between(bounds):
    """Пауза: либо кортеж (min,max) со случайной задержкой, либо число."""
    if isinstance(bounds, (tuple, list)):
        time.sleep(random.uniform(bounds[0], bounds[1]))
    else:
        time.sleep(bounds)


def gql(session, query, variables, op_name):
    """
    Один запрос к GraphQL с повторами. Тело — массив с одним объектом,
    как шлёт сам сайт. Возвращает первый элемент ответа (dict) или кидает.
    """
    payload = [{"operationName": op_name, "variables": variables, "query": query}]
    last_err = None
    for attempt in range(1, C.RETRIES + 1):
        try:
            r = session.post(C.GRAPHQL_URL, json=payload, timeout=30)
            r.raise_for_status()
            data = r.json()
            return data[0]
        except Exception as e:  # noqa: BLE001 - любую сетевую ошибку повторяем
            last_err = e
            wait = attempt * 3
            print(f"    [попытка {attempt}/{C.RETRIES}] ошибка: {e}; жду {wait}с")
            time.sleep(wait)
    raise RuntimeError(f"запрос {op_name} не удался после {C.RETRIES} попыток: {last_err}")


# ----------------------------- фильтр Минск Мир ----------------------------

def is_minsk_mir(obj):
    """True, если объявление относится к Минск Миру (улица из списка ИЛИ метро)."""
    if obj.get("streetUuid") in C.MINSK_MIR_STREET_UUIDS:
        return True
    if obj.get("metroStationName") == C.MINSK_MIR_METRO:
        return True
    return False


def detect_quarter(title):
    """Определяет квартал (дом) Минск Мира по слову в заголовке; '' если не найдено."""
    if not title:
        return ""
    low = title.lower()
    for q in C.MINSK_MIR_QUARTERS:
        if q.lower() in low:
            return q
    return ""


# --------------------------- сбор списка агентства -------------------------

class SourcePaginationChanged(RuntimeError):
    """The live result set moved; a partial pass must never reach storage."""


def fetch_agency_listings(session, agency_uuid):
    """Read complete pages in stable creation order; reconcile live count changes.

    Sorting by newAgainDate DESC moves boosted ads across pages while scanning.
    The public API also supports createdAt ASC (verified live). New listings are
    appended to that order, allowing a growing total without losing old pages.
    A decrease invalidates old offset pages; reconcile a complete new generation.
    Reordering, duplicate UUIDs and incomplete pages still fail closed.
    """
    variables = {"data": {
        "where": {"agencyUuids": [agency_uuid],
                  "addressV2": [{"townUuid": C.TOWN_UUID}], "category": C.CATEGORY},
        "pagination": {"page": 1, "pageSize": C.PAGE_SIZE},
        "sort": [{"by": "createdAt", "order": "ASC"}],
        "extraFields": None, "isReactAdaptiveUA": True,
    }}

    reads = 0
    read_limit = None

    def page(number, probe=False):
        nonlocal reads, read_limit
        if read_limit is not None and reads >= read_limit:
            raise SourcePaginationChanged("Source pagination read budget exhausted")
        reads += 1
        variables["data"]["pagination"]["page"] = number
        # Probes are observations, not additional accepted source pages.
        session.source_pagination_probe = probe
        try:
            response = gql(session, Q.SEARCH_OBJECTS_QUERY, variables, "searchObjects")
        finally:
            session.source_pagination_probe = False
        if response.get("errors") or (response.get("data") or {}).get("searchObjects", {}).get("errors"):
            raise RuntimeError("searchObjects returned GraphQL errors")
        body = response["data"]["searchObjects"]["body"]
        total = body["pagination"]["totalCount"]
        if not isinstance(total, int) or total <= 0:
            raise SourcePaginationChanged("Empty or invalid agency total")
        if read_limit is None:
            # Same bounded scale as three full scans, including growth and probes.
            upper = total + max(20, (total + 19) // 20)
            read_limit = 3 * ((upper + C.PAGE_SIZE - 1) // C.PAGE_SIZE + 2)
        return total, list(body["results"])

    def page_ids(items):
        return [str(item.get("uuid") or "") for item in items]

    def reconcile(number, count, items, initial_total, max_growth):
        """Replace obsolete offset pages with pages from the current count generation.

        Keep the page already returned at the transition, scan forward and wrap
        to the missing prefix. A further count change invalidates that generation.
        Only an exact, complete set from the final generation can be published.
        """
        pages = {}
        total = count

        def observe(n, current, rows):
            nonlocal total, pages
            if current > initial_total + max_growth:
                raise SourcePaginationChanged("Source total grew beyond bounded append allowance")
            if current != total:
                print(f"SOURCE_PAGINATION_RECONCILE {total} -> {current}; invalidate old offsets", flush=True)
                total = current
                pages = {}
            last = (total + C.PAGE_SIZE - 1) // C.PAGE_SIZE
            if n > last:
                if rows:
                    raise SourcePaginationChanged("Unexpected rows beyond final source page")
                return
            expected = min(C.PAGE_SIZE, total - (n - 1) * C.PAGE_SIZE)
            keys = page_ids(rows)
            if len(rows) != expected:
                raise SourcePaginationChanged("Source page size changed")
            if not all(keys) or len(set(keys)) != len(keys):
                raise SourcePaginationChanged("Missing or repeated UUID within source page")
            created = [row.get("createdAt") for row in rows]
            if not all(isinstance(value, str) and value for value in created):
                raise SourcePaginationChanged("Missing createdAt in stable source ordering")
            if created != sorted(created):
                raise SourcePaginationChanged("Source order changed within page")
            pages[n] = rows

        print(f"SOURCE_PAGINATION_RECONCILE start at page {number}, total {total}", flush=True)
        observe(number, count, items)
        while True:
            last = (total + C.PAGE_SIZE - 1) // C.PAGE_SIZE
            if len(pages) < last:
                start = min(number, last)
                number = next(n for n in
                              list(range(start + 1, last + 1)) + list(range(1, start + 1))
                              if n not in pages)
                sleep_between(C.PAUSE_BETWEEN_PAGES)
                observed_total, rows = page(number, probe=True)
                observe(number, observed_total, rows)
                continue

            result = [row for n in range(1, last + 1) for row in pages[n]]
            keys = page_ids(result)
            created = [row["createdAt"] for row in result]
            if len(result) != total or len(set(keys)) != total:
                raise SourcePaginationChanged("Incomplete or repeated UUID in reconciled source pages")
            if created != sorted(created):
                raise SourcePaginationChanged("Source order changed across reconciled pages")

            # Recheck both edges. Count drift starts another bounded generation;
            # a mismatch at unchanged total invalidates this pass.
            changed = False
            for number in sorted({1, last}):
                sleep_between(C.PAUSE_BETWEEN_PAGES)
                observed_total, rows = page(number, probe=True)
                if observed_total != total:
                    observe(number, observed_total, rows)
                    changed = True
                    break
                if page_ids(rows) != page_ids(pages[number]):
                    raise SourcePaginationChanged("Source boundary changed after reconciliation")
            if changed:
                continue
            accept = getattr(session, "accept_source_scan", None)
            if accept:
                accept(agency_uuid, total, pages)
            print(f"SOURCE_PAGINATION_RECONCILED {len(result)} unique rows, {last} pages, {reads} reads", flush=True)
            return result

    def tolerant_scan(initial_total, first):
        """One forward pass with strictly bounded count and UUID discrepancy."""
        observations, result, extra_totals = [], {}, []
        max_total = min_total = initial_total
        last_created = None

        def evidence(number, total, items):
            nonlocal max_total, min_total
            max_total, min_total = max(max_total, total), min(min_total, total)
            if max_total - min_total > drift_allowance(min_total):
                raise SourcePaginationChanged("Source count drift exceeds allowance")
            expected = max(0, min(C.PAGE_SIZE, total - (number - 1) * C.PAGE_SIZE))
            keys = page_ids(items)
            if len(items) != expected or not all(keys) or len(set(keys)) != len(keys):
                raise SourcePaginationChanged("Source page incomplete or invalid UUIDs")
            created = [item.get("createdAt") for item in items]
            if not all(isinstance(value, str) and value for value in created) or created != sorted(created):
                raise SourcePaginationChanged("Source order changed within page")
            return {"agency": agency_uuid, "page": number, "total": total,
                    "returned": len(items), "identifiers": [
                        {"uuid": uid, "code": str(item.get("code") or "")}
                        for uid, item in zip(keys, items)]}

        number = 1
        count, items = initial_total, first
        while True:
            observations.append(evidence(number, count, items))
            for item in items:
                uid = str(item["uuid"])
                if uid not in result:
                    if last_created and item["createdAt"] < last_created:
                        raise SourcePaginationChanged("Source order changed across pages")
                    last_created = item["createdAt"]
                result[uid] = item
            print(f"SOURCE_PAGINATION_BOUNDED page {number}, unique {len(result)}, reported {count}", flush=True)
            if number * C.PAGE_SIZE >= max_total:
                sleep_between(C.PAUSE_BETWEEN_PAGES)
                head_count, head = page(1, probe=True)
                head_evidence = evidence(1, head_count, head)
                if number * C.PAGE_SIZE >= max_total:
                    try:
                        quality = verify_tolerant_pages(observations, C.PAGE_SIZE, head_evidence, extra_totals)
                    except RuntimeError as error:
                        raise SourcePaginationChanged(str(error)) from error
                    accept = getattr(session, "accept_tolerant_source_scan", None)
                    if accept:
                        accept(agency_uuid, observations, head_evidence, extra_totals)
                    print("SOURCE_PAGINATION_QUALITY " + json.dumps(quality, ensure_ascii=False), flush=True)
                    return list(result.values())
                extra_totals.append(head_count)
            number += 1
            sleep_between(C.PAUSE_BETWEEN_PAGES)
            count, items = page(number, probe=True)

    for attempt in range(1, 4):
        if attempt > 1:
            sleep_between(15)
        begin = getattr(session, "begin_source_scan", None)
        if begin:
            begin(agency_uuid)
        try:
            initial_total, first = page(1)
            if drift_allowance(initial_total):
                return tolerant_scan(initial_total, first)
            total = initial_total
            # Allow small, genuine appends, not an unbounded moving target.
            max_growth = max(20, (initial_total + 19) // 20)
            results, seen = [], set()
            last_created = None
            number = 1
            while number <= (total + C.PAGE_SIZE - 1) // C.PAGE_SIZE:
                if number == 1:
                    count, items = initial_total, first
                else:
                    sleep_between(C.PAUSE_BETWEEN_PAGES)
                    count, items = page(number)
                if count < total:
                    return reconcile(number, count, items, initial_total, max_growth)
                if count > initial_total + max_growth:
                    raise SourcePaginationChanged("Source total grew beyond bounded append allowance")
                total = count
                expected = min(C.PAGE_SIZE, total - (number - 1) * C.PAGE_SIZE)
                ids = [str(item.get("uuid") or "") for item in items]
                if len(items) != expected:
                    raise SourcePaginationChanged("Source page size changed")
                if not all(ids) or len(set(ids)) != len(ids) or seen.intersection(ids):
                    raise SourcePaginationChanged("Missing or repeated UUID across source pages")
                created = [item.get("createdAt") for item in items]
                if not all(isinstance(value, str) and value for value in created):
                    raise SourcePaginationChanged("Missing createdAt in stable source ordering")
                if created != sorted(created) or (last_created and created[0] < last_created):
                    raise SourcePaginationChanged("Source order changed across pages")
                last_created = created[-1]
                seen.update(ids)
                results.extend(items)
                print(f"    pass {attempt}: page {number}/{(total + C.PAGE_SIZE - 1) // C.PAGE_SIZE}, unique {len(seen)}/{total}", flush=True)
                number += 1
            sleep_between(C.PAUSE_BETWEEN_PAGES)
            final_total, head = page(1, probe=True)
            if final_total < total:
                return reconcile(1, final_total, head, initial_total, max_growth)
            if final_total != total or [item.get("uuid") for item in head] != [item.get("uuid") for item in first]:
                raise SourcePaginationChanged("Source changed after completed pagination")
            if len(results) != total:
                raise SourcePaginationChanged("Source pass count mismatch")
            return results
        except SourcePaginationChanged as error:
            print(f"SOURCE_PAGINATION_RESTART {attempt}/3: {error}", flush=True)
            if attempt == 3:
                raise


# --------------------------- просмотры -------------------------------------

def map_view_batch(batch, response_items):
    """Do not attribute views when positional correspondence is unverified."""
    if not isinstance(response_items, list) or len(response_items) != len(batch):
        return {uuid: None for uuid in batch}
    output = {}
    for uuid, item in zip(batch, response_items):
        if not isinstance(item, dict):
            output[uuid] = None
            continue
        value = item.get("views")
        try:
            count = int(value) if value is not None else None
            output[uuid] = count if count is not None and count >= 0 else None
        except (TypeError, ValueError):
            output[uuid] = None
    return output


def fetch_views(session, uuids):
    """Fetch exact per-UUID counts through aliased singleton fields in one GraphQL request.

    IMPORTANT: objectsViewsCountsByUuids(uuids:[...]) does not preserve the order of
    the input identifiers. Positional zip() produced incorrect historical figures.
    Explicit aliases keep batching efficient without guessing response order.
    """
    out = {}
    unknown = 0
    for i in range(0, len(uuids), C.VIEWS_BATCH_SIZE):
        batch = uuids[i:i + C.VIEWS_BATCH_SIZE]
        fields = " ".join(
            f"v{j}:objectsViewsCountsByUuids(uuids:{json.dumps([uuid])}){{views}}"
            for j, uuid in enumerate(batch)
        )
        query = "query v{" + fields + "}"
        try:
            resp = gql(session, query, {}, "v")
            data = resp.get("data")
            if resp.get("errors") or not isinstance(data, dict):
                raise ValueError("GraphQL errors or missing data")
            for j, uuid in enumerate(batch):
                item = data.get(f"v{j}")
                if not isinstance(item, list) or len(item) != 1:
                    out[uuid] = None
                    unknown += 1
                    continue
                out[uuid] = map_view_batch([uuid], item)[uuid]
                if out[uuid] is None:
                    unknown += 1
        except (RuntimeError, ValueError, TypeError) as exc:
            print(f"    просмотры: пакет {i} не подтверждён ({exc}); значения неизвестны")
            out.update({uuid: None for uuid in batch})
            unknown += len(batch)
        if i + C.VIEWS_BATCH_SIZE < len(uuids):
            sleep_between(C.PAUSE_BETWEEN_VIEW_BATCHES)
    if unknown:
        print(f"    просмотры: {unknown} значений не определены, не подменяем их чужими")
    return out


def fetch_view_history(session, uuid):
    """
    Для одного объявления тянет накопленные просмотры на несколько дат в прошлом.
    Возвращает dict 'YYYY-MM-DD' -> int(views). Используется один раз для новых.
    """
    hist = {}
    base = now_utc()
    for days in [0] + C.HISTORY_DAYS_BACK:
        ref = (base - dt.timedelta(days=days)).strftime("%Y-%m-%d")
        variables = {"data": {"uuid": uuid, "referenceDate": ref}}
        resp = gql(session, Q.VIEWS_BY_DATE_QUERY, variables, "d")
        if not resp.get("errors"):
            try:
                hist[ref] = int(
                    resp["data"]["objectsDetailViewsCountByUuidAndDate"]["views"]
                )
            except (TypeError, ValueError, KeyError):
                hist[ref] = None
        sleep_between(C.PAUSE_BETWEEN_HISTORY)
    return hist


# --------------------------- хранение --------------------------------------

def load_seen():
    if os.path.exists(C.SEEN_JSON):
        with open(C.SEEN_JSON, encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_seen(seen):
    with open(C.SEEN_JSON, "w", encoding="utf-8") as f:
        json.dump(seen, f, ensure_ascii=False, indent=1)


# Колонки CSV: что хотим видеть в Excel. Сырой полный ответ лежит в raw/.
CSV_FIELDS = [
    "snapshot_at", "agency", "uuid", "code", "userUuid", "contactName",
    "contactEmail", "contactPhone", "is_central_only", "agencyName",
    "quarter", "streetName", "houseNumber", "address", "metroStationName",
    "price", "priceCurrency", "pricePerM2", "priceChangeDirection",
    "priceChangeDate", "areaTotal", "rooms", "storey", "storeys",
    "buildingYear", "availableQuarter", "paymentStatus", "payment_label",
    "customSorting", "isObjectInRealtyDeal", "has3dTour", "hasVideo",
    "createdAt", "updatedAt", "views", "title",
]


def obj_to_row(obj, agency_key, snapshot_at, views_map):
    phones = obj.get("contactPhones") or []
    email = obj.get("contactEmail") or ""
    central_only = 1 if email == "etagiinternational@gmail.com" else 0
    ps = obj.get("paymentStatus")
    return {
        "snapshot_at": snapshot_at,
        "agency": agency_key,
        "uuid": obj.get("uuid"),
        "code": obj.get("code"),
        "userUuid": obj.get("userUuid"),
        "contactName": obj.get("contactName"),
        "contactEmail": email,
        "contactPhone": phones[0] if phones else "",
        "is_central_only": central_only,
        "agencyName": obj.get("agencyName"),
        "quarter": detect_quarter(obj.get("title")),
        "streetName": obj.get("streetName"),
        "houseNumber": obj.get("houseNumber"),
        "address": obj.get("address"),
        "metroStationName": obj.get("metroStationName"),
        "price": obj.get("price"),
        "priceCurrency": obj.get("priceCurrency"),
        "pricePerM2": obj.get("pricePerM2"),
        "priceChangeDirection": obj.get("priceChangeDirection"),
        "priceChangeDate": obj.get("priceChangeDate"),
        "areaTotal": obj.get("areaTotal"),
        "rooms": obj.get("rooms"),
        "storey": obj.get("storey"),
        "storeys": obj.get("storeys"),
        "buildingYear": obj.get("buildingYear"),
        "availableQuarter": obj.get("availableQuarter"),
        "paymentStatus": ps,
        "payment_label": C.PAYMENT_STATUS.get(ps, str(ps)),
        "customSorting": obj.get("customSorting"),
        "isObjectInRealtyDeal": obj.get("isObjectInRealtyDeal"),
        "has3dTour": obj.get("has3dTour"),
        "hasVideo": obj.get("hasVideo"),
        "createdAt": obj.get("createdAt"),
        "updatedAt": obj.get("updatedAt"),
        "views": views_map.get(obj.get("uuid")),
        "title": obj.get("title"),
    }


def append_snapshot_rows(rows):
    new_file = not os.path.exists(C.SNAPSHOTS_CSV)
    with open(C.SNAPSHOTS_CSV, "a", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        if new_file:
            w.writeheader()
        for r in rows:
            w.writerow(r)


# --------------------------- отчёт -----------------------------------------

def build_report(agency_key, mm_objs, views_map, new_uuids):
    lines = []
    lines.append(f"Отчёт сбора — {agency_key} — {now_utc():%Y-%m-%d %H:%M} UTC")
    lines.append(f"Объявлений в Минск Мире: {len(mm_objs)}")
    lines.append(f"Новых (впервые замечены): {len(new_uuids)}")

    # по продвижению
    promo = {}
    for o in mm_objs:
        lab = C.PAYMENT_STATUS.get(o.get("paymentStatus"), "?")
        promo[lab] = promo.get(lab, 0) + 1
    lines.append("Продвижение: " + ", ".join(f"{k}: {v}" for k, v in promo.items()))

    # топ агентов по числу объявлений
    by_agent = {}
    for o in mm_objs:
        key = (o.get("userUuid"), o.get("contactName"))
        by_agent[key] = by_agent.get(key, 0) + 1
    top = sorted(by_agent.items(), key=lambda x: -x[1])[:10]
    lines.append("Топ агентов:")
    for (uid, name), cnt in top:
        lines.append(f"  {cnt:4d}  {name}  ({uid})")

    # топ по просмотрам
    with_views = [(o, views_map.get(o.get("uuid"))) for o in mm_objs]
    with_views = [(o, v) for o, v in with_views if isinstance(v, int)]
    with_views.sort(key=lambda x: -x[1])
    lines.append("Топ-10 по просмотрам:")
    for o, v in with_views[:10]:
        lines.append(f"  {v:6d}  {o.get('contactName')}  {detect_quarter(o.get('title'))}  "
                     f"{o.get('price')} {o.get('priceCurrency')}  code={o.get('code')}")

    return "\n".join(lines)


# --------------------------- основной прогон -------------------------------

def run():
    ensure_dirs()
    seen = load_seen()
    snapshot_at = now_utc().strftime("%Y-%m-%dT%H:%M:%SZ")
    stamp = now_utc().strftime("%Y-%m-%d_%H-%M")

    session = requests.Session()
    session.headers.update({
        "content-type": "application/json",
        "user-agent": C.USER_AGENT,
        "accept": "application/json",
    })

    report_parts = []

    for agency_key, agency_uuid in C.AGENCIES.items():
        print(f"=== Агентство: {agency_key} ===")
        all_objs = fetch_agency_listings(session, agency_uuid)
        mm_objs = [o for o in all_objs if is_minsk_mir(o)]
        print(f"    Минск Мир: {len(mm_objs)} из {len(all_objs)}")

        uuids = [o["uuid"] for o in mm_objs if o.get("uuid")]
        print("    тяну текущие просмотры...")
        views_map = fetch_views(session, uuids)

        # новые объявления — восстановим историю просмотров один раз
        new_uuids = [u for u in uuids if u not in seen]
        if new_uuids:
            print(f"    новых объявлений: {len(new_uuids)}, восстанавливаю историю просмотров...")
        history_store = {}
        for u in new_uuids:
            history_store[u] = fetch_view_history(session, u)

        # пишем строки снимка
        rows = [obj_to_row(o, agency_key, snapshot_at, views_map) for o in mm_objs]
        append_snapshot_rows(rows)

        # обновляем реестр seen
        for o in mm_objs:
            u = o.get("uuid")
            if not u:
                continue
            if u not in seen:
                seen[u] = {
                    "first_seen": snapshot_at,
                    "last_seen": snapshot_at,
                    "agency": agency_key,
                    "code": o.get("code"),
                    "userUuid": o.get("userUuid"),
                    "history_views": history_store.get(u, {}),
                }
            else:
                seen[u]["last_seen"] = snapshot_at

        # сырой снимок (архив) — полный ответ + просмотры
        raw_path = os.path.join(C.RAW_DIR, f"{stamp}_{agency_key}.json")
        with open(raw_path, "w", encoding="utf-8") as f:
            json.dump(
                {"snapshot_at": snapshot_at,
                 "minsk_mir_objects": mm_objs,
                 "views": views_map},
                f, ensure_ascii=False
            )

        report_parts.append(build_report(agency_key, mm_objs, views_map, new_uuids))
        sleep_between(C.PAUSE_BETWEEN_AGENCIES)

    save_seen(seen)

    report = "\n\n".join(report_parts)
    report_path = os.path.join(C.REPORTS_DIR, f"{stamp}.txt")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write(report)
    print("\n" + report)
    print(f"\nГотово. Снимок: {snapshot_at}. Отчёт: {report_path}")


if __name__ == "__main__":
    run()

