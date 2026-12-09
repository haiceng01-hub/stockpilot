// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import "./DemoToken.sol";
import "./DemoStockFactory.sol";

/// @title PortfolioVault — simulated execution ledger for demo portfolios.
/// @notice Users deposit demo tokens; the agent's confirmed rebalance plans are executed
///         here as internal swaps priced at the factory's NAV registry (seeded from the
///         live Coinbase Tokenized Stocks API). No real DEX, no real assets — a
///         simulation, which is exactly what the contest rules require for a product
///         that must not offer trading to US users.
contract PortfolioVault {
    DemoStockFactory public factory;
    /// @notice Internal balances: user => token => amount (18 decimals).
    mapping(address => mapping(address => uint256)) public balances;

    event Deposited(address indexed user, address indexed token, uint256 amount);
    event Withdrawn(address indexed user, address indexed token, uint256 amount);
    event SwapExecuted(
        address indexed user,
        address indexed fromToken,
        address indexed toToken,
        uint256 amountIn,
        uint256 amountOut,
        uint256 navFromE8,
        uint256 navToE8
    );

    constructor(address _factory) {
        factory = DemoStockFactory(_factory);
    }

    function _isSupported(address token) internal view returns (bool) {
        return factory.isStock(token) || token == address(factory.mUSDC());
    }

    function deposit(address token, uint256 amount) external {
        require(_isSupported(token), "unsupported token");
        require(DemoToken(token).transferFrom(msg.sender, address(this), amount), "transferFrom failed");
        balances[msg.sender][token] += amount;
        emit Deposited(msg.sender, token, amount);
    }

    function withdraw(address token, uint256 amount) external {
        require(balances[msg.sender][token] >= amount, "insufficient");
        balances[msg.sender][token] -= amount;
        require(DemoToken(token).transfer(msg.sender, amount), "transfer failed");
        emit Withdrawn(msg.sender, token, amount);
    }

    /// @notice Simulated swap at NAV: amountOut = amountIn * navIn / navOut.
    ///         mUSDC NAV is fixed at $1 (1e8) by convention if not set in the registry.
    function executeSwap(address fromToken, address toToken, uint256 amountIn) external returns (uint256 amountOut) {
        require(fromToken != toToken, "same token");
        require(_isSupported(fromToken) && _isSupported(toToken), "unsupported token");
        require(balances[msg.sender][fromToken] >= amountIn, "insufficient");
        uint256 navFrom = _nav(fromToken);
        uint256 navTo = _nav(toToken);
        require(navFrom > 0 && navTo > 0, "nav unset");
        amountOut = (amountIn * navFrom) / navTo;
        balances[msg.sender][fromToken] -= amountIn;
        balances[msg.sender][toToken] += amountOut;
        emit SwapExecuted(msg.sender, fromToken, toToken, amountIn, amountOut, navFrom, navTo);
    }

    function _nav(address token) internal view returns (uint256) {
        if (token == address(factory.mUSDC())) return 1e8;
        return factory.navPrice(token);
    }
}
