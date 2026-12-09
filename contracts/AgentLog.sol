// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title AgentLog — on-chain attestation of every piece of advice the agent produces.
/// @notice Each rebalance proposal (and each daily drift check) is recorded with the
///         hash of the full advice payload, a short human-readable summary and a
///         timestamp, so the agent's work is publicly auditable on Basescan.
contract AgentLog {
    struct Entry {
        address user;
        bytes32 adviceHash;
        string summary;
        uint256 timestamp;
    }

    Entry[] public entries;
    mapping(address => uint256[]) public entriesByUser;

    event AdviceLogged(address indexed user, uint256 indexed entryId, bytes32 adviceHash, string summary);

    function logAdvice(address user, bytes32 adviceHash, string calldata summary) external returns (uint256 entryId) {
        entryId = entries.length;
        entries.push(Entry({user: user, adviceHash: adviceHash, summary: summary, timestamp: block.timestamp}));
        entriesByUser[user].push(entryId);
        emit AdviceLogged(user, entryId, adviceHash, summary);
    }

    function entryCount() external view returns (uint256) {
        return entries.length;
    }

    function userEntryCount(address user) external view returns (uint256) {
        return entriesByUser[user].length;
    }
}
