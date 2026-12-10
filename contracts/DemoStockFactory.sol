// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import "./DemoToken.sol";

/// @title DemoStockFactory — issues the demo tokenized stocks + mock USDC on Base Sepolia,
///        holds a NAV price registry (seeded from the real Coinbase Tokenized Stocks API),
///        and lets anyone claim one demo portfolio.
/// @notice DEMO ONLY — testnet mocks, no real securities, no investment advice.
contract DemoStockFactory {
    address public owner;
    DemoToken public mAAPL;
    DemoToken public mTSLA;
    DemoToken public mNVDA;
    DemoToken public mUSDC;

    /// @notice USD NAV per whole token, scaled by 1e8. Seeded from the Coinbase
    ///         Tokenized Stocks API (nav_price) at deploy time; owner-updatable so the
    ///         agent can refresh it from the same live source.
    mapping(address => uint256) public navPrice;
    mapping(address => bool) public claimed;

    event NavUpdated(address indexed token, uint256 navPriceE8);
    event PortfolioClaimed(address indexed user);
    event VaultFunded(address indexed vault, uint256 stockFloat, uint256 usdcFloat);

    // Demo claim bundle (18 decimals).
    uint256 public constant CLAIM_AAPL = 10 ether;
    uint256 public constant CLAIM_TSLA = 4 ether;
    uint256 public constant CLAIM_NVDA = 20 ether;
    uint256 public constant CLAIM_USDC = 1000 ether;

    /// @notice Settlement float per stock token held by a vault (18 decimals).
    ///         The vault's swaps are ledger entries; the float is the physical
    ///         inventory that backs them so swapped-in balances can actually be
    ///         withdrawn. Sized ~1,500x above the largest net buy one demo
    ///         portfolio (~$8.5k sleeve) can make in a single rebalance, so a
    ///         full deposit -> swap -> withdraw loop can never be insolvent.
    uint256 public constant VAULT_FLOAT_STOCK = 100_000 ether;
    uint256 public constant VAULT_FLOAT_USDC = 1_000_000 ether;

    constructor(uint256 multAAPL, uint256 multTSLA, uint256 multNVDA) {
        owner = msg.sender;
        mAAPL = new DemoToken("Mock Apple Tokenized Stock", "mAAPL", multAAPL, address(this));
        mTSLA = new DemoToken("Mock Tesla Tokenized Stock", "mTSLA", multTSLA, address(this));
        mNVDA = new DemoToken("Mock NVIDIA Tokenized Stock", "mNVDA", multNVDA, address(this));
        mUSDC = new DemoToken("Mock USD Coin (Demo)", "mUSDC", 1e8, address(this));
        // Inventory for claims.
        mAAPL.mint(address(this), 1_000_000 ether);
        mTSLA.mint(address(this), 1_000_000 ether);
        mNVDA.mint(address(this), 1_000_000 ether);
        mUSDC.mint(address(this), 100_000_000 ether);
    }

    function setNav(address token, uint256 navPriceE8) external {
        require(msg.sender == owner, "not owner");
        navPrice[token] = navPriceE8;
        emit NavUpdated(token, navPriceE8);
    }

    function isStock(address token) public view returns (bool) {
        return token == address(mAAPL) || token == address(mTSLA) || token == address(mNVDA);
    }

    /// @notice Fund a vault with settlement float from factory inventory.
    ///         Owner-only; called once per vault at deploy time. Without this,
    ///         `PortfolioVault.executeSwap` credits ledger balances the vault
    ///         does not physically hold, and `withdraw` of a swapped-in token
    ///         reverts ("balance") — the withdraw breakage found on 2026-12-10.
    function fundVault(address vault) external {
        require(msg.sender == owner, "not owner");
        require(vault != address(0), "zero addr");
        mAAPL.transfer(vault, VAULT_FLOAT_STOCK);
        mTSLA.transfer(vault, VAULT_FLOAT_STOCK);
        mNVDA.transfer(vault, VAULT_FLOAT_STOCK);
        mUSDC.transfer(vault, VAULT_FLOAT_USDC);
        emit VaultFunded(vault, VAULT_FLOAT_STOCK, VAULT_FLOAT_USDC);
    }

    /// @notice Claim one demo portfolio (once per address). This is the judges' 1-minute
    ///         onboarding path and the source of legitimate on-chain activity.
    function claimDemoPortfolio() external {
        require(!claimed[msg.sender], "already claimed");
        claimed[msg.sender] = true;
        mAAPL.transfer(msg.sender, CLAIM_AAPL);
        mTSLA.transfer(msg.sender, CLAIM_TSLA);
        mNVDA.transfer(msg.sender, CLAIM_NVDA);
        mUSDC.transfer(msg.sender, CLAIM_USDC);
        emit PortfolioClaimed(msg.sender);
    }
}
