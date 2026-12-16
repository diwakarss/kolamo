// The Python side of the test protocol, as source text. Used by the Pyodide worker in the app AND by the pack test
// (Pyodide in Node), so the solutions in a built-in pack are verified by exactly the code the learner's run uses.
// `__payirchi_run(request_json)` runs one test case and returns a JSON string:
//   { stdout, stderr, error: string | null, hasReturn: bool, returned: json }
// Request: { source, entry: string | null, args: [...], stdin: string, maxOut: number }.
export const PY_HARNESS = String.raw`
import sys, io, json, math, traceback, contextlib

def __payirchi_jsonable(v, depth=0):
    if depth > 40:
        return "<too deeply nested>"
    if v is None or isinstance(v, (bool, str)):
        return v
    if isinstance(v, int):
        return v
    if isinstance(v, float):
        if math.isnan(v):
            return "nan"
        if math.isinf(v):
            return "inf" if v > 0 else "-inf"
        return v
    if isinstance(v, (list, tuple)):
        return [__payirchi_jsonable(x, depth + 1) for x in v]
    if isinstance(v, dict):
        return {str(k): __payirchi_jsonable(x, depth + 1) for k, x in v.items()}
    if isinstance(v, (set, frozenset)):
        items = [__payirchi_jsonable(x, depth + 1) for x in v]
        try:
            items.sort()
        except TypeError:
            items.sort(key=lambda x: json.dumps(x, sort_keys=True))
        return items
    return repr(v)

def __payirchi_describe(e, fname):
    line = None
    if isinstance(e, SyntaxError) and e.filename == fname:
        line = e.lineno
    else:
        tb = e.__traceback__
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == fname:
                line = tb.tb_lineno
            tb = tb.tb_next
    if isinstance(e, SyntaxError):
        msg = "SyntaxError: " + (e.msg or "invalid syntax")
    else:
        text = str(e)
        msg = type(e).__name__ + (": " + text if text else "")
    return msg + (" (line %d)" % line if line else "")

def __payirchi_run(request_json):
    req = json.loads(request_json)
    fname = "<your code>"
    out, err = io.StringIO(), io.StringIO()
    res = {"stdout": "", "stderr": "", "error": None, "hasReturn": False, "returned": None}
    entry = req.get("entry")
    old_stdin = sys.stdin
    try:
        try:
            code = compile(req["source"], fname, "exec")
        except BaseException as e:
            res["error"] = __payirchi_describe(e, fname)
            return json.dumps(res)
        ns = {"__name__": "__submission__" if entry else "__main__", "__builtins__": __builtins__}
        sys.stdin = io.StringIO(req.get("stdin") or "")
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                exec(code, ns)
                if entry:
                    fn = ns.get(entry)
                    if not callable(fn):
                        res["error"] = "Your code must define a function called " + entry + "(...)."
                    else:
                        value = fn(*req.get("args", []))
                        res["hasReturn"] = True
                        res["returned"] = __payirchi_jsonable(value)
        except SystemExit:
            pass
        except BaseException as e:
            res["error"] = __payirchi_describe(e, fname)
    finally:
        sys.stdin = old_stdin
        mx = int(req.get("maxOut", 20000))
        res["stdout"] = out.getvalue()[:mx]
        res["stderr"] = err.getvalue()[:mx]
    return json.dumps(res)
`
