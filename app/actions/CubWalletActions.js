import alt from "alt-instance";

class CubWalletActions {
    connect() {
        return true;
    }

    disconnect() {
        return true;
    }

    refresh() {
        return true;
    }

    selectAccount(name) {
        return name;
    }

    providerReady() {
        return true;
    }
}

export default alt.createActions(CubWalletActions);
