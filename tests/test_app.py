from backend import main as main_module


def test_check_backend_route_and_startup(monkeypatch) -> None:
    calls = {"count": 0}

    def fake_create_tables() -> None:
        calls["count"] += 1

    monkeypatch.setattr(main_module, "create_tables", fake_create_tables)
    main_module.startup()
    route_paths = {route.path for route in main_module.app.routes}

    assert calls["count"] == 1
    assert "/check_backend" in route_paths
    assert main_module.check_backend() == {"status": "ok"}
