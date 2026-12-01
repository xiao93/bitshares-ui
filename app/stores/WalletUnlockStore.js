import alt from "alt-instance";
import WalletUnlockActions from "actions/WalletUnlockActions";
import SettingsActions from "actions/SettingsActions";
import WalletDb from "stores/WalletDb";
import CubWalletStore from "stores/CubWalletStore";
import ls from "common/localStorage";
import {
    setLocalStorageType,
    isPersistantType
} from "../lib/common/localStorage";

const STORAGE_KEY = "__graphene__";
let ss = new ls(STORAGE_KEY);

class WalletUnlockStore {
    constructor() {
        this.bindActions(WalletUnlockActions);

        // can't use settings store due to possible initialization race conditions
        const storedSettings = ss.get("settings_v4", {});
        if (storedSettings.passwordLogin === undefined) {
            storedSettings.passwordLogin = true;
        }
        let passwordLogin = storedSettings.passwordLogin;
        this.state = {
            locked: true,
            passwordLogin: passwordLogin,
            rememberMe:
                storedSettings.rememberMe === undefined
                    ? true
                    : storedSettings.rememberMe
        };

        this.walletLockTimeout = this._getTimeout(); // seconds (10 minutes)
        this.timeout = null;

        this.bindListeners({
            onChangeSetting: SettingsActions.changeSetting
        });

        // let timeoutSetting = this._getTimeout();

        // if (timeoutSetting) {
        //     this.walletLockTimeout = timeoutSetting;
        // }
    }

    /**
     * Local password unlock is retired. CubWallet holds the keys, so this
     * resolves immediately and does not open the password modal.
     */
    onUnlock({resolve}) {
        this.setState({
            locked: this._isSessionLocked(),
            resolve: null,
            reject: null
        });
        resolve();
    }

    onLock({resolve}) {
        WalletDb.onLock();
        this.setState({
            resolve: null,
            reject: null,
            locked: true
        });
        if (!this.state.rememberMe && !isPersistantType()) {
            setLocalStorageType("persistant");
        }
        if (resolve) resolve();
    }

    _isSessionLocked() {
        const cub = CubWalletStore.getState();
        return !(cub.accounts && cub.accounts.length) || cub.extensionLocked;
    }

    onCancel() {
        if (typeof this.state.reject === "function")
            this.state.reject({isCanceled: true});
        this.setState({resolve: null, reject: null});
    }

    onChange() {
        this.setState({locked: this._isSessionLocked()});
    }

    onChangeSetting(payload) {
        if (payload.setting === "walletLockTimeout") {
            this.walletLockTimeout = payload.value;
            this._clearLockTimeout();
            this._setLockTimeout();
        } else if (payload.setting === "passwordLogin") {
            this.setState({
                passwordLogin: payload.value
            });
        } else if (payload.setting === "rememberMe") {
            this.setState({
                rememberMe: payload.rememberMe
            });
        }
    }

    _setLockTimeout() {
        this._clearLockTimeout();
        /* If the timeout is different from zero, auto unlock the wallet using a timeout */
        if (!!this.walletLockTimeout) {
            this.timeout = setTimeout(() => {
                if (!WalletDb.isLocked()) {
                    console.log(
                        "auto locking after",
                        this.walletLockTimeout,
                        "s"
                    );
                    WalletDb.onLock();
                    this.setState({locked: true});
                }
            }, this.walletLockTimeout * 1000);
        }
    }

    _clearLockTimeout() {
        if (this.timeout) {
            clearTimeout(this.timeout);
            this.timeout = null;
        }
    }

    _getTimeout() {
        return parseInt(ss.get("lockTimeout", 600), 10);
    }

    onCheckLock() {
        this.setState({locked: WalletDb.isLocked()});
    }
}

export default alt.createStore(WalletUnlockStore, "WalletUnlockStore");
