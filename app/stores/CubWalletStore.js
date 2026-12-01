import alt from "alt-instance";
import {FetchChain} from "bitsharesjs";
import CubWalletActions from "actions/CubWalletActions";
import AccountActions from "actions/AccountActions";
import WalletUnlockActions from "actions/WalletUnlockActions";
import {
    getProvider,
    getAccounts,
    getChain,
    requestAccounts,
    subscribe,
    maybeInstallMock,
    INSTALL_URL,
    DOCS_URL
} from "cubwallet/provider";

class CubWalletStore {
    constructor() {
        this.bindActions(CubWalletActions);
        this.state = {
            available: false,
            connecting: false,
            accounts: [],
            chainId: null,
            network: null,
            extensionLocked: false,
            error: null,
            installUrl: INSTALL_URL,
            docsUrl: DOCS_URL
        };
        this._unsubscribe = null;
        this._onInit = this._onInit.bind(this);
        this._onFocus = this._onFocus.bind(this);
        this._handleEvent = this._handleEvent.bind(this);

        // Alt assigns the store model after the constructor returns. setState
        // during construction throws, so detection starts on the next turn.
        const boot = () => {
            if (typeof window === "undefined") return;
            maybeInstallMock(window);
            window.addEventListener("bitshares#initialized", this._onInit);
            window.addEventListener("focus", this._onFocus);
            this._attach(getProvider(window));
        };
        if (typeof setTimeout === "function") setTimeout(boot, 0);
        else boot();
    }

    _attach(provider) {
        if (this._unsubscribe) {
            this._unsubscribe();
            this._unsubscribe = null;
        }
        const available = !!provider;
        this.setState({available, error: available ? null : "not_detected"});
        if (!provider) return;
        this._unsubscribe = subscribe(provider, {
            lock: () => this._handleEvent("lock"),
            unlock: () => this._handleEvent("unlock"),
            chainChanged: data => this._handleEvent("chainChanged", data)
        });
        this._refresh(false);
    }

    _onInit() {
        this._attach(getProvider());
    }

    _onFocus() {
        if (getProvider()) this._refresh(false);
    }

    _handleEvent(event, data) {
        if (event === "lock") {
            this.setState({extensionLocked: true, accounts: []});
            AccountActions.setCubAccounts([]);
            WalletUnlockActions.change();
            return;
        }
        if (event === "unlock" || event === "chainChanged") {
            if (data && data.chainId) {
                this.setState({
                    chainId: data.chainId,
                    network: data.network,
                    extensionLocked: false
                });
            } else {
                this.setState({extensionLocked: false});
            }
            this._refresh(false);
        }
    }

    _applyAccounts(accounts) {
        const list = Array.isArray(accounts) ? accounts : [];
        this.setState({
            accounts: list,
            extensionLocked: false,
            error: null
        });
        list.forEach(account => {
            const key = account.id || account.name;
            if (key) {
                FetchChain("getAccount", key).catch(() => {});
            }
        });
        AccountActions.setCubAccounts(list);
        WalletUnlockActions.change();
    }

    _refresh(requestPermission) {
        const provider = getProvider();
        if (!provider) {
            this.setState({available: false, error: "not_detected"});
            return Promise.resolve([]);
        }
        this.setState({available: true, connecting: !!requestPermission});
        const accountsCall = requestPermission
            ? requestAccounts(provider)
            : getAccounts(provider);
        return accountsCall
            .then(accounts => {
                this._applyAccounts(accounts);
                return getChain(provider);
            })
            .then(chain => {
                if (chain) {
                    this.setState({
                        chainId: chain.chainId,
                        network: chain.network,
                        connecting: false
                    });
                } else {
                    this.setState({connecting: false});
                }
                return this.state.accounts;
            })
            .catch(error => {
                this.setState({
                    connecting: false,
                    error:
                        error && error.message ? error.message : String(error)
                });
                return [];
            });
    }

    onConnect() {
        return this._refresh(true);
    }

    onDisconnect() {
        this.setState({
            accounts: [],
            extensionLocked: true,
            error: null,
            connecting: false
        });
        AccountActions.setCubAccounts([]);
        WalletUnlockActions.change();
    }

    onRefresh() {
        return this._refresh(false);
    }

    onSelectAccount(name) {
        AccountActions.setCurrentAccount(name);
    }

    onProviderReady() {
        this._attach(getProvider());
    }
}

export default alt.createStore(CubWalletStore, "CubWalletStore");
