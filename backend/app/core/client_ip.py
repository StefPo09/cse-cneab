import ipaddress

from fastapi import Request


def normalized_client_ip(
    request: Request,
) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    if request.client is None:
        return None
    try:
        address = ipaddress.ip_address(request.client.host)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        return address.ipv4_mapped
    return address


def limit_bytes(address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bytes:
    """What limits and votes count: an IPv4 address, or an IPv6 /64, because one
    connection usually has a whole block to itself."""
    if isinstance(address, ipaddress.IPv6Address):
        return address.packed[:8]
    return address.packed
