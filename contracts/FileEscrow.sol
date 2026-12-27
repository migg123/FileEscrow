// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

contract FileEscrow {
    enum State { Created, Funded, Settled, Refunded }
    struct Order {
        address seller;
        address buyer;
        uint256 price;
        bytes32 expectedHash;
        uint64 duration;
        uint256 deadline;
        State state;
    }
    address public immutable verifier;
    uint256 public count;
    mapping(uint256 => Order) public orders;
    mapping(address => uint256) public credit;

    event Created(uint256 indexed id, address indexed seller, address indexed buyer);
    event Funded(uint256 indexed id, uint256 deadline);
    event Settled(uint256 indexed id);
    event Refunded(uint256 indexed id);
    event Withdrawn(address indexed seller, uint256 amount);

    constructor(address service) {
        require(service != address(0), "Invalid verifier");
        verifier = service;
    }

    function create(address buyer, uint256 price, bytes32 expectedHash, uint64 duration) external returns (uint256 id) {
        require(buyer != address(0) && buyer != msg.sender, "Invalid buyer");
        require(price > 0 && duration > 0, "Invalid terms");
        id = ++count;
        orders[id] = Order(msg.sender, buyer, price, expectedHash, duration, 0, State.Created);
        emit Created(id, msg.sender, buyer);
    }

    function fund(uint256 id) external payable {
        Order storage o = orders[id];
        require(msg.sender == o.buyer && o.state == State.Created, "Cannot fund");
        require(msg.value == o.price, "Wrong price");
        o.state = State.Funded;
        o.deadline = block.timestamp + o.duration;
        emit Funded(id, o.deadline);
    }

    function settle(uint256 id) external {
        Order storage o = orders[id];
        require(msg.sender == verifier && o.state == State.Funded, "Cannot settle");
        require(block.timestamp < o.deadline, "Expired");
        o.state = State.Settled;
        credit[o.seller] += o.price;
        emit Settled(id);
    }

    function refund(uint256 id) external {
        Order storage o = orders[id];
        require(msg.sender == o.buyer && o.state == State.Funded, "Cannot refund");
        require(block.timestamp >= o.deadline, "Too early");
        o.state = State.Refunded;
        emit Refunded(id);
        (bool ok,) = payable(msg.sender).call{value: o.price}("");
        require(ok, "Transfer failed");
    }

    function withdraw() external {
        uint256 amount = credit[msg.sender];
        require(amount > 0, "No credit");
        credit[msg.sender] = 0;
        emit Withdrawn(msg.sender, amount);
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok, "Transfer failed");
    }
}

