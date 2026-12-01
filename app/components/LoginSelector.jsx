import React from "react";
import {connect} from "alt-react";
import counterpart from "counterpart";
import AccountStore from "stores/AccountStore";
import {isIncognito} from "feature_detect";
import SettingsStore from "stores/SettingsStore";
import IntlActions from "actions/IntlActions";
import CubWalletConnect from "./Login/CubWalletConnect";
import {getLogo} from "branding";
import {Select, Row, Col, Icon} from "bitshares-ui-style-guide";
var logo = getLogo();

const FlagImage = ({flag, width = 50, height = 50}) => {
    return (
        <img
            height={height}
            width={width}
            src={`${__BASE_URL__}language-dropdown/${flag.toUpperCase()}.png`}
        />
    );
};

class LoginSelector extends React.Component {
    constructor(props) {
        super(props);

        this.state = {
            step: 1,
            locales: SettingsStore.getState().defaults.locale,
            currentLocale: SettingsStore.getState().settings.get("locale")
        };
        this.unmounted = false;

        this.handleLanguageSelect = this.handleLanguageSelect.bind(this);
    }

    // componentDidUpdate() {
    // const myAccounts = AccountStore.getMyAccounts();

    // use ChildCount to make sure user is on /create-account page except /create-account/*
    // to prevent redirect when user just registered and need to make backup of wallet or password
    // const childCount = React.Children.count(this.props.children);

    // do redirect to portfolio if user already logged in
    // if (
    //     this.props.history &&
    //     Array.isArray(myAccounts) &&
    //     myAccounts.length !== 0 &&
    //     childCount === 0
    // )
    //     this.props.history.push("/account/" + this.props.currentAccount);
    // }

    componentWillMount() {
        isIncognito(incognito => {
            if (!this.unmounted) {
                this.setState({incognito});
            }
        });
    }

    componentWillUnmount() {
        this.unmounted = true;
    }

    handleLanguageSelect(locale) {
        IntlActions.switchLocale(locale);
        this.setState({
            currentLocale: locale
        });
    }

    languagesFilter(input, option) {
        return (
            option.props.language.toLowerCase().indexOf(input.toLowerCase()) >=
            0
        );
    }

    render() {
        const translator = require("counterpart");

        const flagDropdown = (
            <Select
                showSearch
                filterOption={this.languagesFilter}
                value={this.state.currentLocale}
                onChange={this.handleLanguageSelect}
                style={{width: "123px", marginBottom: "16px"}}
            >
                {this.state.locales.map(locale => (
                    <Select.Option
                        key={locale}
                        language={counterpart.translate("languages." + locale)}
                    >
                        {counterpart.translate("languages." + locale)}
                    </Select.Option>
                ))}
            </Select>
        );

        return (
            <div className="grid-block align-center" id="accountForm">
                <div className="grid-block shrink vertical">
                    <div className="grid-content shrink text-center account-creation">
                        <div>
                            <img src={logo} />
                        </div>

                        <div>
                            <div className="shrink text-center">
                                <div className="grp-menu-item overflow-visible account-drop-down">
                                    <div
                                        className="grp-menu-item overflow-visible login-selector--language-select"
                                        style={{margin: "0 auto"}}
                                        data-intro={translator.translate(
                                            "walkthrough.language_flag"
                                        )}
                                    >
                                        <Row className="login-selector--language-select--wrapper">
                                            <Col span={4}>
                                                <Icon
                                                    type="global"
                                                    className="login-selector--language-select--icon"
                                                />
                                            </Col>
                                            <Col span={20}>{flagDropdown}</Col>
                                        </Row>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <CubWalletConnect />
                    </div>
                </div>
            </div>
        );
    }
}

export default connect(
    LoginSelector,
    {
        listenTo() {
            return [AccountStore];
        },
        getProps() {
            return {
                currentAccount:
                    AccountStore.getState().currentAccount ||
                    AccountStore.getState().passwordAccount
            };
        }
    }
);
