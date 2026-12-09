// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title DemoToken — minimal ERC-20 mock of a Coinbase-style tokenized stock (B20-like).
/// @notice DEMO ONLY. This token is a testnet mock: it confers NO rights in any real
///         security, no voting rights, no dividends, and is not affiliated with or
///         endorsed by Coinbase, Base, or the named companies.
/// @dev Adds a `multiplier` (scaled by 1e8) mirroring the Coinbase Tokenized Stocks
///      structure: realShareEquivalents = tokenBalance * multiplier / 1e8.
contract DemoToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    /// @notice Share-to-token multiplier, scaled by 1e8 (1e8 = 1.0).
    uint256 public multiplier;
    address public owner;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner_, address indexed spender, uint256 value);
    event MultiplierUpdated(uint256 newMultiplier);

    constructor(string memory _name, string memory _symbol, uint256 _multiplier, address _owner) {
        name = _name;
        symbol = _symbol;
        multiplier = _multiplier;
        owner = _owner;
    }

    function setMultiplier(uint256 _multiplier) external {
        require(msg.sender == owner, "not owner");
        multiplier = _multiplier;
        emit MultiplierUpdated(_multiplier);
    }

    function mint(address to, uint256 amount) external {
        require(msg.sender == owner, "not owner");
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) {
            allowance[from][msg.sender] = allowed - amount;
        }
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        require(to != address(0), "zero addr");
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}
