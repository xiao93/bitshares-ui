import assert from "assert";
import {ops} from "bitsharesjs";
import {
    CHAIN_IDS,
    assertCubSignParams,
    attachBroadcast,
    createMockProvider,
    isCubWalletProvider,
    isUserCancellation,
    memoForWallet,
    operationsFromTransaction,
    signAndBroadcast,
    toBroadcastResult,
    toCubOperation
} from "./provider";

describe("cubwallet provider", function() {
    it("recognizes the injected CubWallet object", function() {
        assert.strictEqual(isCubWalletProvider(null), false);
        assert.strictEqual(
            isCubWalletProvider({isBtsWallet: true, request() {}}),
            false
        );
        assert.strictEqual(
            isCubWalletProvider({isCubWallet: true, request() {}}),
            true
        );
    });

    it("converts a transfer into CubWallet operations", function() {
        const ops = operationsFromTransaction({
            operations: [
                [
                    0,
                    {
                        fee: {amount: 0, asset_id: "1.3.0"},
                        from: "1.2.100",
                        to: "1.2.17",
                        amount: {amount: 100000, asset_id: "1.3.0"},
                        memo: "order #123",
                        extensions: []
                    }
                ]
            ]
        });
        assert.deepStrictEqual(ops, [
            [
                "transfer",
                {
                    fee: {amount: "0", asset_id: "1.3.0"},
                    from: "1.2.100",
                    to: "1.2.17",
                    amount: {amount: "100000", asset_id: "1.3.0"},
                    memo: "order #123",
                    extensions: []
                }
            ]
        ]);
    });

    it("uses serializer toObject output and keeps an encrypted memo", function() {
        const body = {
            toObject() {
                return {
                    from: "1.2.1",
                    memo: {
                        from: "BTS111",
                        to: "BTS222",
                        nonce: "1",
                        message: "abcd"
                    }
                };
            }
        };
        const op = toCubOperation([0, body]);
        assert.strictEqual(op[0], "transfer");
        assert.strictEqual(op[1].memo.message, "abcd");
        assert.strictEqual(op[1].memo.from, "BTS111");
    });

    it("turns a plaintext buffer memo into a string", function() {
        assert.strictEqual(memoForWallet(Buffer.from("hello")), "hello");
        assert.strictEqual(memoForWallet({plaintext: "hi"}), "hi");
    });

    it("turns bitsharesjs fromObject ids and Longs into CubWallet JSON", function() {
        const body = ops.transfer.fromObject({
            fee: {amount: 0, asset_id: "1.3.0"},
            from: "1.2.100",
            to: "1.2.17",
            amount: {amount: 100000, asset_id: "1.3.0"},
            extensions: []
        });
        body.memo = "order #123";
        assert.strictEqual(typeof body.from, "number");
        assert.strictEqual(body.fee.asset_id, 0);
        const opsOut = operationsFromTransaction({operations: [[0, body]]});
        assert.deepStrictEqual(opsOut, [
            [
                "transfer",
                {
                    fee: {amount: "0", asset_id: "1.3.0"},
                    from: "1.2.100",
                    to: "1.2.17",
                    amount: {amount: "100000", asset_id: "1.3.0"},
                    memo: "order #123",
                    extensions: []
                }
            ]
        ]);
        assertCubSignParams(opsOut);
    });

    it("converts a limit-order expiration number into an ISO timestamp", function() {
        const body = ops.limit_order_create.fromObject({
            fee: {amount: 0, asset_id: "1.3.0"},
            seller: "1.2.100",
            amount_to_sell: {amount: "1", asset_id: "1.3.0"},
            min_to_receive: {amount: "1", asset_id: "1.3.113"},
            expiration: "2030-01-01T00:00:00",
            fill_or_kill: false,
            extensions: []
        });
        assert.strictEqual(typeof body.expiration, "number");
        assert.strictEqual(typeof body.seller, "number");
        const op = toCubOperation([1, body]);
        assert.strictEqual(op[0], "limit_order_create");
        assert.strictEqual(op[1].seller, "1.2.100");
        assert.strictEqual(op[1].expiration, "2030-01-01T00:00:00");
        assert.strictEqual(op[1].fill_or_kill, false);
        assertCubSignParams([op]);
    });

    it("rejects the raw fromObject shape the way CubWallet's serializer does", function() {
        const provider = createMockProvider();
        return signAndBroadcast(provider, [
            [
                "transfer",
                {from: 100, to: "1.2.17", amount: {amount: "1", asset_id: 0}}
            ]
        ])
            .then(() => {
                throw new Error("expected rejection");
            })
            .catch(error => {
                assert.strictEqual(error.message, "invalid account id: 100");
            });
    });

    it("normalizes nested proposal operations", function() {
        const ops = operationsFromTransaction([
            [
                "proposal_create",
                {
                    fee_paying_account: "1.2.100",
                    proposed_ops: [
                        [
                            "transfer",
                            {
                                from: "1.2.100",
                                to: "1.2.17",
                                amount: {amount: "1", asset_id: 0}
                            }
                        ]
                    ],
                    extensions: []
                }
            ]
        ]);
        assert.strictEqual(ops[0][0], "proposal_create");
        assert.deepStrictEqual(ops[0][1].proposed_ops[0], [
            "transfer",
            {
                from: "1.2.100",
                to: "1.2.17",
                amount: {amount: "1", asset_id: "1.3.0"}
            }
        ]);
    });

    it("signs and broadcasts through the mock provider", function() {
        const provider = createMockProvider();
        const operations = [
            [
                "transfer",
                {
                    from: "1.2.0",
                    to: "1.2.17",
                    amount: {amount: "1", asset_id: "1.3.0"},
                    extensions: []
                }
            ]
        ];
        return provider
            .request({method: "bts_chainId"})
            .then(chain => {
                assert.strictEqual(chain.chainId, CHAIN_IDS.mainnet);
                assert.strictEqual(chain.network, "mainnet");
                return provider.request({method: "bts_requestAccounts"});
            })
            .then(accounts => {
                assert.strictEqual(accounts[0].name, "committee-account");
                return signAndBroadcast(provider, operations);
            })
            .then(result => {
                assert.strictEqual(result.broadcasted, true);
                const broadcast = toBroadcastResult(result);
                assert.strictEqual(broadcast[0].id, result.txid);
                const tr = {operations};
                let callback = false;
                attachBroadcast(tr, operations, provider);
                return tr
                    .broadcast(() => {
                        callback = true;
                    })
                    .then(res => {
                        assert.strictEqual(callback, true);
                        assert.strictEqual(res[0].id, result.txid);
                        assert.strictEqual(res[0].broadcasted, true);
                    });
            });
    });

    it("rejects an empty operation list and an unknown method", function() {
        const provider = createMockProvider();
        return signAndBroadcast(provider, [])
            .then(() => {
                throw new Error("expected rejection");
            })
            .catch(error => {
                assert.strictEqual(error.message, "operations 不能为空");
                return provider.request({method: "bts_signMessage"});
            })
            .then(() => {
                throw new Error("expected rejection");
            })
            .catch(error => {
                assert.ok(error.message.indexOf("不支持的方法") === 0);
            });
    });

    it("treats extension rejection and timeout as a cancellation", function() {
        assert.strictEqual(
            isUserCancellation(new Error("用户拒绝了请求")),
            true
        );
        assert.strictEqual(
            isUserCancellation(new Error("用户关闭了确认窗口")),
            true
        );
        assert.strictEqual(isUserCancellation(new Error("请求超时")), true);
        assert.strictEqual(
            isUserCancellation(new Error("invalid account id: 100")),
            false
        );
    });

    it("forwards lock, unlock and chainChanged", function() {
        const provider = createMockProvider();
        const seen = [];
        provider.on("lock", () => seen.push("lock"));
        provider.on("chainChanged", data => seen.push(data.network));
        provider.emit("lock");
        provider.emit("chainChanged", {
            chainId: CHAIN_IDS.testnet,
            network: "testnet"
        });
        assert.deepStrictEqual(seen, ["lock", "testnet"]);
    });
});
