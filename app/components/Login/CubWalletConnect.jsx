import React from "react";
import {connect} from "alt-react";
import Translate from "react-translate-component";
import CubWalletStore from "stores/CubWalletStore";
import AccountStore from "stores/AccountStore";
import CubWalletActions from "actions/CubWalletActions";
import AccountActions from "actions/AccountActions";

class CubWalletConnect extends React.Component {
    _connect(event) {
        if (event) event.preventDefault();
        CubWalletActions.connect();
    }

    _disconnect(event) {
        if (event) event.preventDefault();
        CubWalletActions.disconnect();
    }

    _select(event) {
        AccountActions.setCurrentAccount(event.target.value);
    }

    render() {
        const {
            available,
            connecting,
            accounts,
            chainId,
            network,
            extensionLocked,
            error,
            installUrl,
            docsUrl,
            currentAccount,
            compact
        } = this.props;
        const connected = accounts && accounts.length > 0 && !extensionLocked;
        let statusKey = "cubwallet.ready";
        if (connected) statusKey = "cubwallet.connected";
        else if (extensionLocked) statusKey = "cubwallet.locked";

        return (
            <div className={compact ? "" : "cubwallet-connect"}>
                {!compact ? (
                    <div>
                        <Translate content="cubwallet.title" component="h4" />
                        <Translate content="cubwallet.intro" component="p" />
                    </div>
                ) : (
                    <Translate content="cubwallet.intro" component="p" />
                )}

                {!available ? (
                    <div>
                        <Translate
                            content="cubwallet.not_detected"
                            component="p"
                        />
                        <p>
                            <a
                                className="button primary"
                                href={installUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <Translate content="cubwallet.install" />
                            </a>
                        </p>
                        <p>
                            <a
                                href={docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <Translate content="cubwallet.docs" />
                            </a>
                        </p>
                    </div>
                ) : null}

                {available ? (
                    <div>
                        <p>
                            <Translate content={statusKey} />
                            {network ? (
                                <span>
                                    {" "}
                                    ({network}
                                    {chainId ? " " + chainId.substr(0, 8) : ""})
                                </span>
                            ) : null}
                        </p>
                        {connected && accounts.length > 1 ? (
                            <p>
                                <label>
                                    <Translate content="cubwallet.active_account" />{" "}
                                    <select
                                        value={
                                            currentAccount || accounts[0].name
                                        }
                                        onChange={this._select}
                                    >
                                        {accounts.map(account => (
                                            <option
                                                key={account.id || account.name}
                                                value={account.name}
                                            >
                                                {account.name} ({account.id})
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </p>
                        ) : null}
                        {connected && accounts.length === 1 ? (
                            <p>
                                {accounts[0].name} ({accounts[0].id})
                            </p>
                        ) : null}
                        <p>
                            {connected ? (
                                <button
                                    className="button hollow"
                                    onClick={this._disconnect.bind(this)}
                                >
                                    <Translate content="cubwallet.disconnect" />
                                </button>
                            ) : (
                                <button
                                    id="cubwallet_connect_button"
                                    className="button primary"
                                    onClick={this._connect.bind(this)}
                                    disabled={connecting}
                                >
                                    <Translate
                                        content={
                                            connecting
                                                ? "cubwallet.connecting"
                                                : "cubwallet.connect"
                                        }
                                    />
                                </button>
                            )}
                        </p>
                    </div>
                ) : null}

                <Translate
                    content="cubwallet.create_in_extension"
                    component="p"
                />
                <Translate content="cubwallet.watch_only" component="p" />

                {error && error !== "not_detected" ? (
                    <p className="has-error">{error}</p>
                ) : null}
            </div>
        );
    }
}

CubWalletConnect = connect(
    CubWalletConnect,
    {
        listenTo() {
            return [CubWalletStore, AccountStore];
        },
        getProps() {
            const state = CubWalletStore.getState();
            return {
                available: state.available,
                connecting: state.connecting,
                accounts: state.accounts,
                chainId: state.chainId,
                network: state.network,
                extensionLocked: state.extensionLocked,
                error: state.error,
                installUrl: state.installUrl,
                docsUrl: state.docsUrl,
                currentAccount: AccountStore.getState().currentAccount
            };
        }
    }
);

export default CubWalletConnect;
