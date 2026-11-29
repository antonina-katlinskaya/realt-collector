"""One read-only request to discover supported public pagination/filter fields.
No collection, credentials, or changes to production data.
"""
import requests
import config as C

q = """query PaginationSchema {
  __schema {
    queryType { fields { name args { name type { kind name ofType { kind name ofType { kind name } } } } } }
    types { kind name inputFields { name type { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } enumValues { name } }
  }
}"""
try:
    response = requests.post(C.GRAPHQL_URL,
        json=[{"operationName": "PaginationSchema", "query": q, "variables": {}}],
        headers={"content-type": "application/json", "accept": "application/json", "user-agent": C.USER_AGENT},
        timeout=25)
    print("HTTP status:", response.status_code)
    response.raise_for_status()
    body = response.json()[0]
    schema = (body.get("data") or {}).get("__schema")
    if not schema:
        print("Schema discovery unavailable:", str(body.get("errors"))[:500])
    else:
        types = {item["name"]: item for item in schema["types"]}
        def base(t):
            while t and not t.get("name"):
                t = t.get("ofType")
            return (t or {}).get("name")
        query = next(f for f in schema["queryType"]["fields"] if f["name"] == "searchObjects")
        queue = [base(arg["type"]) for arg in query["args"]]
        seen = set()
        while queue:
            name = queue.pop(0)
            if not name or name in seen:
                continue
            seen.add(name)
            node = types.get(name) or {}
            if node.get("kind") == "INPUT_OBJECT":
                fields = [(f["name"], base(f["type"])) for f in node.get("inputFields") or []]
                print(name, fields)
                queue.extend(t for _, t in fields)
            elif node.get("kind") == "ENUM":
                print(name, [v["name"] for v in node.get("enumValues") or []])
except Exception as exc:
    print("Read-only probe unavailable:", type(exc).__name__, str(exc)[:250])
