// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {FHE, euint32} from "@fhevm/solidity/lib/FHE.sol";
import {SepoliaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title SportsCheck - 运动数据上链 + 成就NFT（单合约实现）
/// @notice 存证以字符串哈希形式保存；满足规则自动铸造成就NFT
contract SportsCheck is ERC721, Ownable, SepoliaConfig {
    using Strings for uint256;

    struct Activity {
        string activityHash; // 运动数据哈希（由前端/后端预处理）
        uint64 timestamp; // 区块时间戳（秒）
    }

    enum AchievementType {
        None,
        Streak7
    }

    // 用户 -> 活动记录数组
    mapping(address => Activity[]) private _userActivities;

    // 用户 -> 天索引是否已有打卡（避免同一天重复计入连续天数）
    mapping(address => mapping(uint64 => bool)) private _userDayRecorded;
    // 用户 -> 最近一次打卡的天索引
    mapping(address => uint64) private _lastActivityDay;
    // 用户 -> 当前连续天数（按自然日计算）
    mapping(address => uint256) private _currentStreak;
    // 用户 -> 当前连续天数（密文，用于前端解密展示）
    mapping(address => euint32) private _encStreak;

    // 成就 URI 配置（owner 可设置）
    mapping(uint8 => string) private _achievementURI;
    // 用户 -> 成就是否已获得
    mapping(address => mapping(uint8 => bool)) private _hasAchievement;

    // tokenId 自增
    uint256 private _nextTokenId = 1;
    // tokenId -> 元数据 URI
    mapping(uint256 => string) private _tokenURIs;

    event ActivityRecorded(
        address indexed user,
        string activityHash,
        uint64 indexed timestamp,
        uint64 indexed dayIndex,
        uint256 currentStreak
    );

    event AchievementMinted(
        address indexed user,
        uint8 indexed achievementType,
        uint256 indexed tokenId
    );

    constructor(address initialOwner) ERC721("SportsCheck Achievement", "SPCHK") Ownable(initialOwner) {}

    // ============ 记录打卡 ============

    function recordActivity(string calldata activityHash) external {
        _recordActivity(msg.sender, activityHash);
    }

    /// @dev 仅合约所有者可代用户记录（用于后端代传场景/合规风控）
    function recordActivityFor(address user, string calldata activityHash) external onlyOwner {
        _recordActivity(user, activityHash);
    }

    function _recordActivity(address user, string calldata activityHash) internal {
        uint64 ts = uint64(block.timestamp);
        uint64 dayIndex = uint64(ts / 1 days);

        _userActivities[user].push(Activity({activityHash: activityHash, timestamp: ts}));

        // 仅首次记录该自然日才计入 streak
        if (!_userDayRecorded[user][dayIndex]) {
            _userDayRecorded[user][dayIndex] = true;

            uint64 lastDay = _lastActivityDay[user];
            if (lastDay == 0) {
                _currentStreak[user] = 1;
                _encStreak[user] = FHE.asEuint32(1);
            } else if (dayIndex == lastDay) {
                // 同一天多次打卡不重复计数（已由条件避免）
            } else if (dayIndex == lastDay + 1) {
                // 连续自然日
                _currentStreak[user] = _currentStreak[user] + 1;
                _encStreak[user] = FHE.add(_encStreak[user], FHE.asEuint32(1));
            } else {
                // 断档，重置为 1
                _currentStreak[user] = 1;
                _encStreak[user] = FHE.asEuint32(1);
            }
            _lastActivityDay[user] = dayIndex;

            // 检查并自动铸造 7 天连续打卡成就
            _checkAndMintStreak7(user);

            // 允许合约与用户地址解密最新密文 streak
            if (FHE.isInitialized(_encStreak[user])) {
                FHE.allowThis(_encStreak[user]);
                FHE.allow(_encStreak[user], user);
            }
        }

        emit ActivityRecorded(user, activityHash, ts, dayIndex, _currentStreak[user]);
    }

    // ============ 成就逻辑 ============

    function setAchievementURI(uint8 achievementType, string calldata uri) external onlyOwner {
        _achievementURI[achievementType] = uri;
    }

    function hasAchievement(address user, uint8 achievementType) public view returns (bool) {
        return _hasAchievement[user][achievementType];
    }

    function _checkAndMintStreak7(address user) internal {
        if (!hasAchievement(user, uint8(AchievementType.Streak7)) && _currentStreak[user] >= 7) {
            string memory uri = _achievementURI[uint8(AchievementType.Streak7)];
            _mintAchievement(user, uint8(AchievementType.Streak7), bytes(uri).length > 0 ? uri : _defaultStreak7TokenURI(user));
        }
    }

    /// @notice 管理员自定义铸造任意成就（用于基于链下数据的里程/卡路里等成就）
    function mintAchievement(address user, string calldata metadataURI) external onlyOwner returns (uint256 tokenId) {
        tokenId = _mintAchievement(user, uint8(AchievementType.None), metadataURI);
    }

    function _mintAchievement(address to, uint8 achievementType, string memory metadataURI) internal returns (uint256 tokenId) {
        tokenId = _nextTokenId++;
        _safeMint(to, tokenId);
        _tokenURIs[tokenId] = metadataURI;
        if (achievementType != uint8(AchievementType.None)) {
            _hasAchievement[to][achievementType] = true;
        }
        emit AchievementMinted(to, achievementType, tokenId);
    }

    // ============ 只读接口 ============

    function getActivityCount(address user) external view returns (uint256) {
        return _userActivities[user].length;
    }

    function getActivityByIndex(address user, uint256 index) external view returns (string memory activityHash, uint64 timestamp) {
        Activity storage a = _userActivities[user][index];
        return (a.activityHash, a.timestamp);
    }

    function getUserStreak(address user) external view returns (uint256) {
        return _currentStreak[user];
    }

    /// @notice 返回用户连续天数的密文句柄；前端在公网使用 Relayer SDK、在本地网使用 Mock 解密
    function getUserStreakHandle(address user) external view returns (euint32) {
        return _encStreak[user];
    }

    function tokensOfOwner(address owner) external view returns (uint256[] memory) {
        uint256 supply = _nextTokenId - 1;
        uint256 count;
        for (uint256 i = 1; i <= supply; i++) {
            if (_ownerOf(i) == owner) count++;
        }
        uint256[] memory ids = new uint256[](count);
        uint256 p;
        for (uint256 i2 = 1; i2 <= supply; i2++) {
            if (_ownerOf(i2) == owner) ids[p++] = i2;
        }
        return ids;
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        require(_ownerOf(tokenId) != address(0), "Nonexistent token");
        string memory uri = _tokenURIs[tokenId];
        return uri;
    }

    // ============ 辅助 ============

    function _defaultStreak7TokenURI(address user) internal pure returns (string memory) {
        // 简单的 data:URI 演示（可替换为 IPFS 链接）
        string memory addrStr = Strings.toHexString(uint160(user), 20);
        string memory json = string(
            abi.encodePacked(
                unicode'{"name":"7-Day Streak","description":"连续7天运动打卡","attributes":[{"trait_type":"type","value":"streak7"}],"external_url":"https://example.com/achievement/streak7/',
                addrStr,
                '"}'
            )
        );
        return string(abi.encodePacked("data:application/json;utf8,", json));
    }
}


