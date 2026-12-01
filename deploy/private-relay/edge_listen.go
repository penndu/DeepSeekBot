package main

import (
	"errors"
	"net"
	"net/netip"
	"sync"
	"syscall"
	"time"
)

// Tailscale's ranges: `tailscale serve` commonly owns :443 on these addresses.
var edgeSkippedPrefixes = []netip.Prefix{
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("fd7a:115c:a1e0::/48"),
}

// listenEdge binds TCP 443 on every address first. When another process already
// owns 443 on a Tailscale address (for example `tailscale serve`), the wildcard
// bind fails, so it falls back to binding each eligible interface address
// directly. Another owner on an eligible address is a real conflict: binding the
// remaining addresses (often only container bridges) would leave the public
// address unserved, so the fallback reports the port as busy instead.
func listenEdge(explicit string) (net.Listener, error) { return listenEdgePort(explicit, "443") }

func listenEdgePort(explicit, port string) (net.Listener, error) {
	if explicit != "" {
		return net.Listen("tcp", explicit)
	}
	listener, err := net.Listen("tcp", ":"+port)
	if err == nil || !errors.Is(err, syscall.EADDRINUSE) {
		return listener, err
	}
	addresses, _ := net.InterfaceAddrs()
	var listeners []net.Listener
	for _, ip := range edgeBindCandidates(addresses) {
		l, bindErr := net.Listen("tcp", net.JoinHostPort(ip.String(), port))
		if errors.Is(bindErr, syscall.EADDRINUSE) {
			for _, bound := range listeners {
				_ = bound.Close()
			}
			return nil, bindErr
		}
		if bindErr == nil {
			listeners = append(listeners, l)
		}
	}
	if len(listeners) == 0 {
		return nil, err
	}
	return newMultiListener(listeners), nil
}

func edgeBindCandidates(addresses []net.Addr) []netip.Addr {
	var out []netip.Addr
	for _, address := range addresses {
		prefix, err := netip.ParsePrefix(address.String())
		if err != nil {
			continue
		}
		ip := prefix.Addr().Unmap()
		if !ip.IsValid() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsMulticast() || ip.IsUnspecified() {
			continue
		}
		skipped := false
		for _, p := range edgeSkippedPrefixes {
			if p.Contains(ip) {
				skipped = true
				break
			}
		}
		if !skipped {
			out = append(out, ip)
		}
	}
	return out
}

type multiListener struct {
	listeners []net.Listener
	accepted  chan net.Conn
	done      chan struct{}
	once      sync.Once
}

func newMultiListener(listeners []net.Listener) *multiListener {
	m := &multiListener{listeners: listeners, accepted: make(chan net.Conn), done: make(chan struct{})}
	for _, l := range listeners {
		go func(l net.Listener) {
			var delay time.Duration
			for {
				conn, err := l.Accept()
				if errors.Is(err, net.ErrClosed) {
					return
				}
				if err != nil {
					delay = min(max(5*time.Millisecond, 2*delay), time.Second)
					timer := time.NewTimer(delay)
					select {
					case <-timer.C:
						continue
					case <-m.done:
						timer.Stop()
						return
					}
				}
				delay = 0
				select {
				case m.accepted <- conn:
				case <-m.done:
					_ = conn.Close()
					return
				}
			}
		}(l)
	}
	return m
}

func (m *multiListener) Accept() (net.Conn, error) {
	select {
	case conn := <-m.accepted:
		return conn, nil
	case <-m.done:
		return nil, net.ErrClosed
	}
}

func (m *multiListener) Close() error {
	m.once.Do(func() {
		close(m.done)
		for _, l := range m.listeners {
			_ = l.Close()
		}
	})
	return nil
}

func (m *multiListener) Addr() net.Addr { return m.listeners[0].Addr() }
