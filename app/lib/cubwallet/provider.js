/**
 * CubWallet (小熊钱包) page provider.
 *
 * The extension injects a frozen `window.bitshares` into https pages and
 * http://localhost / http://127.0.0.1 (top frame only). RPC is
 * `provider.request({ method, params })`. There is no Beet-style API and no
 * `window.cubwallet` object.
 *
 * Implemented methods: bts_chainId, bts_accounts, bts_requestAccounts,
 * bts_signTransaction, bts_signAndBroadcast.
 * Events: lock, unlock, chainChanged, plus the DOM event `bitshares#initialized`.
 *
 * Signing takes `params.operations` only (`[name|id, data]`, 1–10 ops). The
 * extension fills the fee (when amount is 0), reference block and expiration,
 * encrypts plaintext memos, and can broadcast. It does not sign arbitrary
 * messages, switch networks, register accounts, or decrypt history memos.
 */

export const INSTALL_URL =
    "https://github.com/CubWallet/cubwallet-extension/releases/latest";
export const DOCS_URL = "https://cubwallet.github.io/docs/";

export const CHAIN_IDS = {
    mainnet: "4018d7844c78f6a6c41c6a552b898022310fc5dec06da467ee7905a8dad512c8",
    testnet: "39f5e2ede1f8bc1a3a54a7914414e3779e33193f1f5693510e73cb7a87617447"
};

const CORE_ASSET = "1.3.0";

let operationNames = null;

function getOperationName(id) {
    if (operationNames == null) {
        operationNames = [];
        try {
            const {ChainTypes} = require("bitsharesjs");
            const {buildOperationNames} = require("../common/operationNames");
            operationNames = buildOperationNames(
                Object.keys(ChainTypes.operations)
            );
        } catch (e) {
            operationNames = [];
        }
    }
    if (typeof id === "string" && id && !/^\d+$/.test(id)) return id;
    const numeric = typeof id === "number" ? id : parseInt(id, 10);
    return operationNames[numeric] || id;
}

export function getWindow(win) {
    if (win) return win;
    return typeof window !== "undefined" ? window : null;
}

export function isCubWalletProvider(provider) {
    return !!(
        provider &&
        provider.isCubWallet === true &&
        typeof provider.request === "function"
    );
}

export function getProvider(win) {
    const target = getWindow(win);
    if (!target) return null;
    const provider = target.bitshares;
    return isCubWalletProvider(provider) ? provider : null;
}

export function whenReady(win, timeoutMs) {
    const target = getWindow(win);
    const existing = getProvider(target);
    if (existing) return Promise.resolve(existing);
    if (!target || typeof target.addEventListener !== "function") {
        return Promise.reject(notDetectedError());
    }
    const timeout = timeoutMs == null ? 3000 : timeoutMs;
    return new Promise((resolve, reject) => {
        const onInit = () => {
            cleanup();
            const provider = getProvider(target);
            if (provider) resolve(provider);
            else reject(notDetectedError());
        };
        const timer = setTimeout(() => {
            cleanup();
            const provider = getProvider(target);
            if (provider) resolve(provider);
            else reject(notDetectedError());
        }, timeout);
        const cleanup = () => {
            clearTimeout(timer);
            target.removeEventListener("bitshares#initialized", onInit);
        };
        target.addEventListener("bitshares#initialized", onInit);
    });
}

export function notDetectedError() {
    const error = new Error(
        "CubWallet was not detected. Install the extension and open this page over https or http://localhost."
    );
    error.code = "not_detected";
    error.installUrl = INSTALL_URL;
    return error;
}

export function request(provider, method, params) {
    if (!isCubWalletProvider(provider)) {
        return Promise.reject(notDetectedError());
    }
    return provider.request({method, params});
}

export function getChain(provider) {
    return request(provider, "bts_chainId");
}

export function getAccounts(provider) {
    return request(provider, "bts_accounts");
}

export function requestAccounts(provider) {
    return request(provider, "bts_requestAccounts");
}

export function signTransaction(provider, operations) {
    return request(provider, "bts_signTransaction", {operations});
}

export function signAndBroadcast(provider, operations) {
    return request(provider, "bts_signAndBroadcast", {operations});
}

export function subscribe(provider, handlers) {
    if (!provider || typeof provider.on !== "function") return function() {};
    const wrapped = {};
    Object.keys(handlers || {}).forEach(event => {
        wrapped[event] = data => {
            try {
                handlers[event](data);
            } catch (e) {
                /* listener errors must not break the provider */
            }
        };
        provider.on(event, wrapped[event]);
    });
    return function unsubscribe() {
        if (typeof provider.removeListener !== "function") return;
        Object.keys(wrapped).forEach(event => {
            provider.removeListener(event, wrapped[event]);
        });
    };
}

function isLong(value) {
    return (
        value &&
        typeof value === "object" &&
        typeof value.low === "number" &&
        typeof value.high === "number" &&
        typeof value.toString === "function"
    );
}

function isBuffer(value) {
    return (
        (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) ||
        (value &&
            typeof value === "object" &&
            value.constructor &&
            value.constructor.name === "Buffer")
    );
}

function integerToString(value) {
    if (value == null) return value;
    if (typeof value === "string") return value;
    if (typeof value === "bigint") return value.toString();
    if (isLong(value)) return value.toString();
    if (typeof value === "number") {
        if (!isFinite(value)) return "0";
        return String(Math.trunc(value));
    }
    if (typeof value.toString === "function") return value.toString();
    return String(value);
}

function assetId(value) {
    if (value === 0 || value === "0") return CORE_ASSET;
    return integerToString(value);
}

function isAsset(value) {
    return (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        value.amount != null &&
        value.asset_id != null &&
        typeof value.toPublicKeyString !== "function"
    );
}

function isOperationPair(value) {
    if (!Array.isArray(value) || value.length !== 2) return false;
    const type = value[0];
    const body = value[1];
    if (typeof type !== "number" && typeof type !== "string") return false;
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    if (isBuffer(body)) return false;
    return true;
}

/**
 * Plaintext memo for CubWallet. Encrypted `{from,to,nonce,message}` objects
 * are left unchanged; the extension encrypts strings itself.
 */
export function memoForWallet(memo) {
    if (memo == null || memo === "") return undefined;
    if (typeof memo === "string") return memo;
    if (isBuffer(memo)) return memo.toString("utf-8");
    if (typeof memo === "object") {
        if (memo.plaintext != null) return String(memo.plaintext);
        if (
            memo.from &&
            memo.to &&
            memo.message != null &&
            memo.nonce != null
        ) {
            return toPlain(memo);
        }
    }
    return String(memo);
}

export function toPlain(value) {
    if (value == null) return value;
    if (typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") return value;
    if (typeof value === "bigint") return value.toString();
    if (isLong(value)) return value.toString();
    if (isBuffer(value)) return value.toString("hex");
    if (value instanceof Uint8Array) {
        return Buffer.from(value).toString("hex");
    }
    if (typeof value.toPublicKeyString === "function") {
        return value.toPublicKeyString();
    }
    if (value instanceof Date) {
        return value.toISOString().replace(/\.\d{3}Z$/, "");
    }
    if (
        typeof value.toObject === "function" &&
        (Object.prototype.hasOwnProperty.call(value, "toObject") ||
            (value.constructor &&
                value.constructor !== Object &&
                value.constructor !== Array))
    ) {
        try {
            const plain = value.toObject();
            if (plain && plain !== value && typeof plain === "object") {
                return toPlain(plain);
            }
        } catch (e) {
            /* fall through to a field copy */
        }
    }
    if (isOperationPair(value)) return toCubOperation(value);
    if (Array.isArray(value)) return value.map(toPlain);
    if (isAsset(value)) {
        return {
            amount: integerToString(value.amount),
            asset_id: assetId(value.asset_id)
        };
    }
    if (typeof value === "object") {
        const out = {};
        Object.keys(value).forEach(key => {
            if (key.charAt(0) === "_") return;
            const field = value[key];
            if (typeof field === "function") return;
            if (key === "memo") {
                const memo = memoForWallet(field);
                if (memo !== undefined) out.memo = toPlain(memo);
                return;
            }
            if ((key === "proposed_ops" || key === "op") && field != null) {
                out[key] = toPlain(field);
                return;
            }
            out[key] = toPlain(field);
        });
        return out;
    }
    return value;
}

let bitsharesOps = undefined;

function getOps() {
    if (bitsharesOps !== undefined) return bitsharesOps;
    try {
        bitsharesOps = require("bitsharesjs").ops || null;
    } catch (e) {
        bitsharesOps = null;
    }
    return bitsharesOps;
}

function isPlaintextMemo(memo) {
    if (typeof memo === "string") return true;
    return !!(
        memo &&
        typeof memo === "object" &&
        memo.plaintext != null &&
        memo.from == null &&
        memo.message == null
    );
}

function omitUndefined(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return value;
    const out = {};
    Object.keys(value).forEach(key => {
        if (value[key] !== undefined) out[key] = value[key];
    });
    return out;
}

/**
 * bitsharesjs `Serializer.fromObject` stores protocol ids as instance numbers
 * (`1.2.100` becomes `100`, `1.3.0` becomes `0`) and int64 amounts as Longs.
 * CubWallet's serializer only accepts the JSON form (`"1.2.100"`, decimal
 * strings, ISO timestamps) and rejects anything else before the approval
 * window opens. `ops[name].toObject` is the inverse of that fromObject.
 * A plaintext memo is not a memo_data struct, so it is kept aside.
 */
function materializeOperation(name, data) {
    if (!data || typeof data !== "object") return data;
    const serializer = getOps() && getOps()[name];
    if (!serializer || typeof serializer.toObject !== "function") return data;
    const memo = data.memo;
    const keepMemo = isPlaintextMemo(memo);
    const copy = {};
    Object.keys(data).forEach(key => {
        copy[key] = data[key];
    });
    if (keepMemo) delete copy.memo;
    try {
        const wired = serializer.toObject(copy);
        if (keepMemo) {
            wired.memo =
                typeof memo === "string" ? memo : String(memo.plaintext);
        }
        return wired;
    } catch (e) {
        return data;
    }
}

export function toCubOperation(pair) {
    if (!isOperationPair(pair)) {
        throw new Error("operation must be [type, data]");
    }
    const name = getOperationName(pair[0]);
    let data = toPlain(materializeOperation(name, pair[1]));
    data = omitUndefined(data);
    if (data && data.proposed_ops) {
        data.proposed_ops = data.proposed_ops.map(entry => {
            if (entry && entry.op && isOperationPair(entry.op)) {
                return {op: toCubOperation(entry.op)};
            }
            if (isOperationPair(entry)) return toCubOperation(entry);
            return toPlain(entry);
        });
    }
    return [name, data];
}

const ACCOUNT_FIELDS = {
    from: true,
    to: true,
    seller: true,
    account: true,
    issuer: true,
    registrar: true,
    referrer: true,
    fee_paying_account: true,
    funding_account: true,
    payer: true,
    authorizing_account: true,
    account_to_list: true,
    account_to_upgrade: true,
    issue_to_account: true,
    withdraw_from_account: true,
    withdraw_to_account: true,
    witness_account: true,
    committee_member_account: true,
    owner: true
};

/**
 * Checks the JSON shape CubWallet's serializer accepts. The real extension
 * throws these messages inside buildTransaction, before the approval window.
 */
export function assertCubSignParams(operations) {
    if (!Array.isArray(operations) || operations.length === 0) {
        throw new Error("operations 不能为空");
    }
    operations.forEach(op => {
        if (
            !Array.isArray(op) ||
            op.length !== 2 ||
            !op[1] ||
            typeof op[1] !== "object"
        ) {
            throw new Error("operation must be [type, data]");
        }
        assertCubValue(op[1]);
    });
    return operations;
}

function assertCubValue(value, key) {
    if (
        value == null ||
        typeof value === "string" ||
        typeof value === "boolean"
    ) {
        return;
    }
    if (typeof value === "number") {
        if (ACCOUNT_FIELDS[key])
            throw new Error("invalid account id: " + value);
        if (key === "asset_id") throw new Error("invalid asset id: " + value);
        if (
            key === "expiration" ||
            key === "expiration_time" ||
            key === "new_expiration"
        ) {
            throw new Error("invalid time " + value);
        }
        return;
    }
    if (isLong(value)) throw new Error("invalid integer " + (key || ""));
    if (Array.isArray(value)) {
        value.forEach(item => assertCubValue(item, key));
        return;
    }
    if (typeof value === "object") {
        Object.keys(value).forEach(child =>
            assertCubValue(value[child], child)
        );
    }
}

const USER_CANCEL_MESSAGES = [
    "用户拒绝了请求",
    "用户关闭了确认窗口",
    "请求超时"
];

/** True when the extension closed the approval without signing. */
export function isUserCancellation(error) {
    const message =
        error && error.message ? String(error.message) : String(error || "");
    return USER_CANCEL_MESSAGES.some(item => message.indexOf(item) !== -1);
}

export function operationsFromTransaction(tr) {
    const source = tr && tr.operations ? tr.operations : tr;
    if (!Array.isArray(source) || !source.length) {
        throw new Error("operations 不能为空");
    }
    return source.map(toCubOperation);
}

/**
 * Shape expected by TransactionConfirmActions: an array whose first item
 * has `id` (txid). CubWallet does not return the including block number.
 */
export function toBroadcastResult(result) {
    const txid = result && (result.txid || result.id);
    return [
        {
            id: txid,
            block_num: null,
            trx_num: null,
            broadcasted: !!(result && result.broadcasted),
            signed_transaction: result ? result.signed_transaction : null
        }
    ];
}

export function attachBroadcast(tr, operations, provider) {
    tr.broadcast = function(wasBroadcastCallback) {
        const active = provider || getProvider();
        return signAndBroadcast(active, operations).then(result => {
            if (typeof wasBroadcastCallback === "function") {
                wasBroadcastCallback();
            }
            return toBroadcastResult(result);
        });
    };
    return tr;
}

/**
 * In-page stand-in used by unit tests and `?cubwallet=mock`.
 * It never talks to a node. `handlers` may replace individual methods.
 */
export function createMockProvider(handlers) {
    const custom = handlers || {};
    const listeners = {};
    let authorized = [];
    const provider = {
        isCubWallet: true,
        isBtsWallet: true,
        request(args) {
            if (typeof window !== "undefined") {
                window.__cubwalletCalls = window.__cubwalletCalls || [];
                window.__cubwalletCalls.push(
                    args && args.method ? args.method : "invalid"
                );
            }
            if (!args || typeof args.method !== "string") {
                return Promise.reject(new Error("method required"));
            }
            if (custom[args.method]) {
                return Promise.resolve(custom[args.method](args.params));
            }
            if (args.method === "bts_chainId") {
                return Promise.resolve({
                    chainId: CHAIN_IDS.mainnet,
                    network: "mainnet"
                });
            }
            if (args.method === "bts_accounts") {
                return Promise.resolve(authorized.slice());
            }
            if (args.method === "bts_requestAccounts") {
                authorized = [{id: "1.2.0", name: "committee-account"}];
                return Promise.resolve(authorized.slice());
            }
            if (
                args.method === "bts_signTransaction" ||
                args.method === "bts_signAndBroadcast"
            ) {
                const operations =
                    args.params && args.params.operations
                        ? args.params.operations
                        : [];
                try {
                    assertCubSignParams(operations);
                } catch (error) {
                    return Promise.reject(error);
                }
                return Promise.resolve({
                    txid:
                        "mocktxidmocktxidmocktxidmocktxidmocktxidmocktxidmock",
                    broadcasted: args.method === "bts_signAndBroadcast",
                    signed_transaction: {
                        ref_block_num: 1,
                        ref_block_prefix: 2,
                        expiration: "2030-01-01T00:00:00",
                        operations: operations,
                        extensions: [],
                        signatures: ["00"]
                    }
                });
            }
            return Promise.reject(new Error("不支持的方法: " + args.method));
        },
        on(event, fn) {
            if (!listeners[event]) listeners[event] = [];
            listeners[event].push(fn);
        },
        removeListener(event, fn) {
            const list = listeners[event] || [];
            listeners[event] = list.filter(item => item !== fn);
        },
        emit(event, data) {
            (listeners[event] || []).forEach(fn => fn(data));
        }
    };
    return provider;
}

export function mockRequested(win) {
    const target = getWindow(win);
    if (!target || !target.location) return false;
    const search = target.location.search || "";
    const hash = target.location.hash || "";
    return (
        /[?&]cubwallet=mock(?:&|$)/.test(search) ||
        /[?&]cubwallet=mock(?:&|$)/.test(hash)
    );
}

export function maybeInstallMock(win) {
    const target = getWindow(win);
    if (!target || target.bitshares) return null;
    if (!mockRequested(target)) return null;
    const provider = createMockProvider();
    try {
        Object.defineProperty(target, "bitshares", {
            value: provider,
            writable: false,
            configurable: true,
            enumerable: true
        });
    } catch (e) {
        target.bitshares = provider;
    }
    if (
        typeof target.dispatchEvent === "function" &&
        typeof Event !== "undefined"
    ) {
        target.dispatchEvent(new Event("bitshares#initialized"));
    }
    return provider;
}
