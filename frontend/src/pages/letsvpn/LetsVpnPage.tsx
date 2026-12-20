import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, WheelEvent as ReactWheelEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  ConfigProvider,
  Divider,
  Form,
  Input,
  Layout,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  GlobalOutlined,
  HomeOutlined,
  LinkOutlined,
  PoweroffOutlined,
  RadarChartOutlined,
  ReloadOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SettingOutlined,
  SwapOutlined,
  SyncOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';

import { useTheme } from '@/hooks/useTheme';
import { HttpUtil } from '@/utils';
import { setMessageInstance } from '@/utils/messageBus';
import AppSidebar from '@/layouts/AppSidebar';

interface KuaiConfigInfo {
  configured: boolean;
  url: string;
  hasToken: boolean;
  source: string;
}

interface KuaiRegion {
  code: string;
  name: string;
  zh: string;
  group: string;
}

interface KuaiServiceItem {
  ok: boolean;
  label: string;
}

interface KuaiServices {
  tcp: KuaiServiceItem;
  udp: KuaiServiceItem;
  dns: KuaiServiceItem;
  core: KuaiServiceItem;
}

interface KuaiSiteProbe {
  id: 'ali' | 'google' | 'github' | 'youtube';
  name: string;
  via: 'direct' | 'proxy';
  ok: boolean;
  http_code: number;
  latency_ms: number;
}

interface KuaiProbeResult {
  sites: KuaiSiteProbe[];
  egress?: {
    ok: boolean;
    ip: string;
    loc: string;
    colo: string;
    latency_ms: number;
  };
  services?: KuaiServices;
  checked_at?: number;
}

type KuaiMode = 'full_speed' | 'full_mask';

interface KuaiStatus {
  container: {
    running: boolean;
    status: string;
    health: string;
    started_at: string;
  };
  gui: {
    page: string;
    vpn_ui: string;
    modal?: boolean;
    tun_connected?: boolean;
  };
  egress: {
    ok: boolean;
    ip: string;
    loc: string;
    colo: string;
    latency_ms: number;
  };
  services?: KuaiServices;
  mode?: KuaiMode;
  busy: boolean;
  last_region: string;
  crop: { x: number; y: number; w: number; h: number };
  regions: KuaiRegion[];
  switched_to?: string;
}

const REGION_FLAGS: Record<string, string> = {
  AUTO: '⚡',
  SG: '🇸🇬',
  HK: '🇭🇰',
  TW: '🇹🇼',
  JP: '🇯🇵',
  KR: '🇰🇷',
  TH: '🇹🇭',
  MY: '🇲🇾',
  PH: '🇵🇭',
  ID: '🇮🇩',
  IN: '🇮🇳',
  GB: '🇬🇧',
  DE: '🇩🇪',
  FR: '🇫🇷',
  CH: '🇨🇭',
  IE: '🇮🇪',
  SE: '🇸🇪',
  US: '🇺🇸',
  CA: '🇨🇦',
  AU: '🇦🇺',
  BR: '🇧🇷',
};

const SITE_ORDER: Array<{ id: KuaiSiteProbe['id']; name: string; via: 'direct' | 'proxy' }> = [
  { id: 'ali', name: '阿里连接', via: 'direct' },
  { id: 'google', name: '谷歌连接', via: 'proxy' },
  { id: 'github', name: 'GitHub 连接', via: 'proxy' },
  { id: 'youtube', name: 'YouTube 连接', via: 'proxy' },
];

const JSON_OPTS = {
  headers: { 'Content-Type': 'application/json' },
  timeout: 75000,
  silentSuccess: true,
};

function getBasePath(): string {
  const raw = (typeof window !== 'undefined' && window.X_UI_BASE_PATH) || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

function latencyColor(ms: number): string {
  if (ms <= 0) return '#ff4d4f';
  if (ms < 500) return '#22c55e';
  if (ms < 1200) return '#faad14';
  return '#ff7a45';
}

function SiteIcon({ id }: { id: KuaiSiteProbe['id'] }) {
  if (id === 'ali') {
    return (
      <span
        aria-hidden="true"
        style={{
          width: 40,
          height: 40,
          borderRadius: '50%',
          background: '#ff6a00',
          color: '#fff',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 700,
          fontSize: 15,
          flexShrink: 0,
        }}
      >
        [- -]
      </span>
    );
  }
  if (id === 'google') {
    return (
      <span
        aria-hidden="true"
        style={{
          width: 40,
          height: 40,
          borderRadius: '50%',
          background: '#fff',
          border: '1px solid rgba(128,128,128,0.2)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
          <path
            fill="#4285F4"
            d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.81z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.07 7.93-2.92l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z"
          />
          <path
            fill="#EA4335"
            d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77z"
          />
        </svg>
      </span>
    );
  }
  if (id === 'github') {
    return (
      <span
        aria-hidden="true"
        style={{
          width: 40,
          height: 40,
          borderRadius: '50%',
          background: '#6f42c1',
          color: '#fff',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56v-2c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.16 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
        </svg>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{
        width: 40,
        height: 40,
        borderRadius: '50%',
        background: '#ff0033',
        color: '#fff',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5v14l11-7z" />
      </svg>
    </span>
  );
}

export default function LetsVpnPage() {
  const { antdThemeConfig } = useTheme();
  const [messageApi, contextHolder] = message.useMessage();
  const [configForm] = Form.useForm<{ url: string; token: string }>();

  const [cfg, setCfg] = useState<KuaiConfigInfo | null>(null);
  const [status, setStatus] = useState<KuaiStatus | null>(null);
  const [probes, setProbes] = useState<Record<string, KuaiSiteProbe>>({});
  const [probingTarget, setProbingTarget] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [imgTick, setImgTick] = useState(() => Date.now());
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [imgError, setImgError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setMessageInstance(messageApi);
  }, [messageApi]);

  const basePath = useMemo(() => getBasePath(), []);
  const screenshotUrl = `${basePath}panel/api/kuai/screenshot?crop=1&t=${imgTick}`;

  const refreshScreen = useCallback(() => {
    setImgError(false);
    setImgTick(Date.now());
  }, []);

  const loadConfig = useCallback(async () => {
    const res = await HttpUtil.get<KuaiConfigInfo>('/panel/api/kuai/config', undefined, {
      silent: true,
    });
    if (res.success && res.obj) {
      setCfg(res.obj);
      return res.obj;
    }
    return null;
  }, []);

  const fetchStatus = useCallback(
    async (fast = false) => {
      setLoadingStatus(true);
      try {
        const url = fast ? '/panel/api/kuai/status?fast=1' : '/panel/api/kuai/status';
        const res = await HttpUtil.get<KuaiStatus>(url, undefined, { silent: true });
        if (res.success && res.obj) {
          setStatus(res.obj);
        } else if (res.msg) {
          messageApi.error(res.msg);
        }
      } finally {
        setLoadingStatus(false);
      }
    },
    [messageApi],
  );

  const runProbe = useCallback(
    async (target?: KuaiSiteProbe['id']) => {
      setProbingTarget(target || 'all');
      try {
        const url = target ? `/panel/api/kuai/probe?target=${target}` : '/panel/api/kuai/probe';
        const res = await HttpUtil.get<KuaiProbeResult>(url, undefined, {
          silent: true,
          timeout: 20000,
        });
        if (res.success && res.obj) {
          const data = res.obj;
          setProbes((prev) => {
            const next = { ...prev };
            for (const item of data.sites || []) {
              next[item.id] = item;
            }
            return next;
          });
          setStatus((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              services: data.services || prev.services,
              egress: data.egress?.ok ? data.egress : prev.egress,
            };
          });
        } else if (res.msg) {
          messageApi.error(res.msg);
        }
      } finally {
        setProbingTarget(null);
      }
    },
    [messageApi],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      const info = await loadConfig();
      if (!active) return;
      if (info?.configured) {
        await fetchStatus(false);
        refreshScreen();
        if (active) {
          void runProbe();
        }
      } else {
        setConfigOpen(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadConfig, fetchStatus, refreshScreen, runProbe]);

  useEffect(() => {
    if (!autoRefresh || !cfg?.configured) return undefined;
    const timer = window.setInterval(() => {
      refreshScreen();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, cfg?.configured, refreshScreen]);

  const handleSaveConfig = async () => {
    const values = await configForm.validateFields();
    setSavingConfig(true);
    try {
      const res = await HttpUtil.post<KuaiConfigInfo>('/panel/api/kuai/config', values, {
        headers: { 'Content-Type': 'application/json' },
        silent: true,
      });
      if (res.success && res.obj) {
        setCfg(res.obj);
        setConfigOpen(false);
        messageApi.success('控制器配置已保存');
        await fetchStatus(false);
        refreshScreen();
        void runProbe();
      } else {
        messageApi.error(res.msg || '保存失败');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSwitchRegion = async (region: KuaiRegion) => {
    setActing(`region:${region.code}`);
    const hide = messageApi.loading(
      `正在安全断开并切换至 ${REGION_FLAGS[region.code] || ''} ${region.zh}（约 15-35 秒）...`,
      0,
    );
    try {
      const res = await HttpUtil.post<KuaiStatus>(
        '/panel/api/kuai/region',
        { region: region.code },
        JSON_OPTS,
      );
      if (res.success && res.obj) {
        setStatus(res.obj);
        refreshScreen();
        if (res.obj.egress?.ok) {
          messageApi.success(
            `已切换至 ${region.zh}，当前出口：${res.obj.egress.ip} (${res.obj.egress.loc || res.obj.egress.colo})`,
          );
          void runProbe();
        } else if (res.obj.gui?.modal) {
          messageApi.warning(`${region.zh} 返回弹窗提示，请查看右侧实时画面或换选其他地区`);
        } else {
          messageApi.warning(`已点选 ${region.zh}，请查看右侧实时画面确认连接状态`);
        }
      } else {
        messageApi.error(res.msg || '切换失败');
        refreshScreen();
      }
    } finally {
      hide();
      setActing(null);
    }
  };

  const handleSwitchMode = async (mode: KuaiMode) => {
    if (status?.mode === mode || acting) return;
    const label = mode === 'full_mask' ? '安全模式 (Full Mask)' : '极速模式 (Full Speed)';
    setActing(`mode:${mode}`);
    const hide = messageApi.loading(`正在断开并切换至 ${label}，随后自动重连...`, 0);
    try {
      const res = await HttpUtil.post<KuaiStatus>(
        '/panel/api/kuai/mode',
        { mode, reconnect: true },
        JSON_OPTS,
      );
      if (res.success && res.obj) {
        setStatus(res.obj);
        refreshScreen();
        if (res.obj.egress?.ok) {
          messageApi.success(`已切换至 ${label} 并恢复出口连接`);
          void runProbe();
        } else {
          messageApi.warning(`已切换至 ${label}，请查看右侧画面确认连接状态`);
        }
      } else {
        messageApi.error(res.msg || '模式切换失败');
        refreshScreen();
      }
    } finally {
      hide();
      setActing(null);
    }
  };

  const handleAction = async (action: string, label: string) => {
    setActing(`action:${action}`);
    const hide = messageApi.loading(`正在执行：${label}...`, 0);
    try {
      const res = await HttpUtil.post<KuaiStatus>('/panel/api/kuai/action', { action }, JSON_OPTS);
      if (res.success && res.obj) {
        setStatus(res.obj);
        refreshScreen();
        messageApi.success(`${label}完成`);
        if (action === 'connect' || action === 'reconnect' || action === 'restart_container') {
          void runProbe();
        }
      } else {
        messageApi.error(res.msg || `${label}失败`);
        refreshScreen();
      }
    } finally {
      hide();
      setActing(null);
    }
  };

  const handleImageClick = async (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (acting || !imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const cropW = status?.crop?.w || 687;
    const cropH = status?.crop?.h || 516;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * cropW);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * cropH);
    setActing('click');
    try {
      const res = await HttpUtil.post<KuaiStatus>(
        '/panel/api/kuai/click',
        { x, y, cropped: true },
        { headers: { 'Content-Type': 'application/json' }, timeout: 20000, silent: true },
      );
      if (res.success && res.obj) {
        setStatus((prev) => ({
          ...res.obj!,
          egress: prev?.egress || res.obj!.egress,
        }));
      } else if (res.msg) {
        messageApi.error(res.msg);
      }
      window.setTimeout(refreshScreen, 350);
    } finally {
      setActing(null);
    }
  };

  const handleScroll = async (delta: number) => {
    if (acting) return;
    setActing('scroll');
    try {
      await HttpUtil.post<KuaiStatus>(
        '/panel/api/kuai/scroll',
        { x: 412, y: 334, delta, cropped: true },
        { headers: { 'Content-Type': 'application/json' }, timeout: 15000, silent: true },
      );
      window.setTimeout(refreshScreen, 300);
    } finally {
      setActing(null);
    }
  };

  const handleImageWheel = (e: ReactWheelEvent<HTMLButtonElement>) => {
    e.preventDefault();
    void handleScroll(e.deltaY > 0 ? -4 : 4);
  };

  const regions = status?.regions || [];
  const autoRegions = regions.filter((r) => r.group === 'auto');
  const asiaRegions = regions.filter((r) => r.group === 'asia');
  const europeRegions = regions.filter((r) => r.group === 'europe');
  const americaRegions = regions.filter(
    (r) => r.group === 'north_america' || r.group === 'south_america',
  );
  const oceaniaRegions = regions.filter((r) => r.group === 'oceania');

  const activeLoc = (status?.egress?.loc || '').toUpperCase();
  const isConnected = status?.egress?.ok || status?.gui?.vpn_ui === 'connected';
  const currentMode: KuaiMode = status?.mode === 'full_speed' ? 'full_speed' : 'full_mask';
  const busy = Boolean(acting) || Boolean(status?.busy);

  const openConfigModal = () => {
    configForm.setFieldsValue({
      url: cfg?.url || '',
      token: '',
    });
    setConfigOpen(true);
  };

  const renderRegionButtons = (list: KuaiRegion[]) => (
    <Space wrap size={[8, 8]}>
      {list.map((reg) => {
        const isCurrent =
          (reg.code !== 'AUTO' && activeLoc === reg.code) ||
          (activeLoc === '' && status?.last_region === reg.code);
        const isSwitchingThis = acting === `region:${reg.code}`;
        return (
          <Button
            key={reg.code}
            type={isCurrent ? 'primary' : 'default'}
            loading={isSwitchingThis}
            disabled={busy && !isSwitchingThis}
            onClick={() => void handleSwitchRegion(reg)}
            style={{ minWidth: 106 }}
          >
            <span>
              {REGION_FLAGS[reg.code] || '🌐'} {reg.zh}
            </span>
          </Button>
        );
      })}
    </Space>
  );

  const svc = status?.services;
  const tcpOk = svc ? svc.tcp.ok : Boolean(isConnected);
  const udpOk = svc ? svc.udp.ok : Boolean(isConnected);
  const dnsOk = svc ? svc.dns.ok : Boolean(status?.egress?.ok);
  const coreOk = svc ? svc.core.ok : status?.container?.health === 'healthy';

  return (
    <ConfigProvider theme={antdThemeConfig}>
      {contextHolder}
      <Layout>
        <AppSidebar />
        <Layout className="content-shell">
          <Layout.Content className="content-area" style={{ padding: 16 }}>
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              {/* Header Bar */}
              <Card size="small">
                <Row align="middle" justify="space-between" gutter={[12, 12]}>
                  <Col>
                    <Space size={10} align="center">
                      <RocketOutlined aria-hidden style={{ fontSize: 22 }} />
                      <div>
                        <Typography.Title level={4} style={{ margin: 0 }}>
                          快连 VPN 出口管理
                        </Typography.Title>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          PassWall 风格连通性探测 · 极速/安全模式切换 · 全球 21 节点一键直切
                        </Typography.Text>
                      </div>
                    </Space>
                  </Col>
                  <Col>
                    <Space wrap>
                      <Button
                        icon={<RadarChartOutlined aria-hidden />}
                        loading={probingTarget === 'all'}
                        disabled={busy || !cfg?.configured}
                        onClick={() => void runProbe()}
                      >
                        一键探测
                      </Button>
                      <Button
                        icon={<ReloadOutlined aria-hidden />}
                        loading={loadingStatus}
                        disabled={busy}
                        onClick={() => {
                          void fetchStatus(false);
                          refreshScreen();
                        }}
                      >
                        刷新状态
                      </Button>
                      <Button
                        type="primary"
                        icon={<LinkOutlined aria-hidden />}
                        loading={acting === 'action:connect'}
                        disabled={busy}
                        onClick={() => void handleAction('connect', '连接 VPN')}
                      >
                        连接
                      </Button>
                      <Button
                        icon={<SyncOutlined aria-hidden />}
                        loading={acting === 'action:reconnect'}
                        disabled={busy}
                        onClick={() => void handleAction('reconnect', '重连 VPN')}
                      >
                        重连
                      </Button>
                      <Button
                        danger
                        icon={<PoweroffOutlined aria-hidden />}
                        loading={acting === 'action:disconnect'}
                        disabled={busy}
                        onClick={() => void handleAction('disconnect', '断开 VPN')}
                      >
                        断开
                      </Button>
                      <Popconfirm
                        title="确认重启快连容器？"
                        description="重启过程约 30-50 秒，所有经由快连的代理连接会短暂中断并自动恢复。"
                        onConfirm={() => void handleAction('restart_container', '重启容器')}
                        okText="确认重启"
                        cancelText="取消"
                      >
                        <Button
                          danger
                          type="dashed"
                          loading={acting === 'action:restart_container'}
                          disabled={busy}
                        >
                          重启容器
                        </Button>
                      </Popconfirm>
                      <Button icon={<SettingOutlined aria-hidden />} onClick={openConfigModal}>
                        连接设置
                      </Button>
                    </Space>
                  </Col>
                </Row>
              </Card>

              {cfg && !cfg.configured && (
                <Alert
                  type="warning"
                  showIcon
                  message="尚未配置快连控制器连接"
                  description="请点击右上角「连接设置」，填入内网 kuai-ctrl 地址与认证 Token。"
                  action={
                    <Button size="small" type="primary" onClick={openConfigModal}>
                      立即配置
                    </Button>
                  }
                />
              )}

              {status?.gui?.modal && (
                <Alert
                  type="warning"
                  showIcon
                  message="快连客户端当前存在弹窗提示"
                  description="请查看右侧实时画面内容（如地区维护提示），可点击右侧「关闭弹窗」或直接换选其他地区。"
                  action={
                    <Button
                      size="small"
                      disabled={busy}
                      onClick={() => void handleAction('dismiss_popup', '关闭弹窗')}
                    >
                      关闭弹窗
                    </Button>
                  }
                />
              )}

              {/* PassWall-Style Row 1: Service & Protocol Status */}
              <Row gutter={[12, 12]}>
                <Col xs={24} sm={12} lg={6}>
                  <Card size="small" styles={{ body: { padding: '14px 16px' } }}>
                    <Space size={14} align="center" style={{ width: '100%' }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          background: '#14b8d4',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 18,
                          flexShrink: 0,
                        }}
                      >
                        <SendOutlined aria-hidden />
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <Typography.Text
                          type="secondary"
                          style={{ fontSize: 12, display: 'block' }}
                        >
                          TCP 出口 {status?.egress?.ip ? `· ${status.egress.ip}` : ''}
                        </Typography.Text>
                        <Typography.Text
                          strong
                          style={{
                            fontSize: 15,
                            color: tcpOk ? '#22c55e' : '#ff4d4f',
                          }}
                        >
                          {svc?.tcp?.label || (tcpOk ? '运行中' : '未连接')}
                          {status?.egress?.ok && activeLoc
                            ? ` (${REGION_FLAGS[activeLoc] || ''} ${activeLoc})`
                            : ''}
                        </Typography.Text>
                      </div>
                    </Space>
                  </Card>
                </Col>

                <Col xs={24} sm={12} lg={6}>
                  <Card size="small" styles={{ body: { padding: '14px 16px' } }}>
                    <Space size={14} align="center" style={{ width: '100%' }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          background: '#f5a623',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 18,
                          flexShrink: 0,
                        }}
                      >
                        <SwapOutlined aria-hidden />
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <Typography.Text
                          type="secondary"
                          style={{ fontSize: 12, display: 'block' }}
                        >
                          UDP 转发 (SOCKS5)
                        </Typography.Text>
                        <Typography.Text
                          strong
                          style={{
                            fontSize: 15,
                            color: udpOk ? '#22c55e' : '#ff4d4f',
                          }}
                        >
                          {svc?.udp?.label || (udpOk ? '运行中' : '未运行')}
                        </Typography.Text>
                      </div>
                    </Space>
                  </Card>
                </Col>

                <Col xs={24} sm={12} lg={6}>
                  <Card size="small" styles={{ body: { padding: '14px 16px' } }}>
                    <Space size={14} align="center" style={{ width: '100%' }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          background: '#1677ff',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        DNS
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <Typography.Text
                          type="secondary"
                          style={{ fontSize: 12, display: 'block' }}
                        >
                          DNS 解析 (DoH / 隧道)
                        </Typography.Text>
                        <Typography.Text
                          strong
                          style={{
                            fontSize: 15,
                            color: dnsOk ? '#22c55e' : '#ff4d4f',
                          }}
                        >
                          {svc?.dns?.label || (dnsOk ? '运行中' : '异常')}
                        </Typography.Text>
                      </div>
                    </Space>
                  </Card>
                </Col>

                <Col xs={24} sm={12} lg={6}>
                  <Card size="small" styles={{ body: { padding: '14px 16px' } }}>
                    <Space size={14} align="center" style={{ width: '100%' }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          background: currentMode === 'full_mask' ? '#1677ff' : '#13c2c2',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 18,
                          flexShrink: 0,
                        }}
                      >
                        {currentMode === 'full_mask' ? (
                          <SafetyCertificateOutlined aria-hidden />
                        ) : (
                          <ThunderboltOutlined aria-hidden />
                        )}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <Typography.Text
                          type="secondary"
                          style={{ fontSize: 12, display: 'block' }}
                        >
                          快连核心 · {currentMode === 'full_mask' ? '安全模式' : '极速模式'}
                        </Typography.Text>
                        <Typography.Text
                          strong
                          style={{
                            fontSize: 15,
                            color: coreOk ? '#22c55e' : '#faad14',
                          }}
                        >
                          {svc?.core?.label || status?.container?.health || '检测中'}
                        </Typography.Text>
                      </div>
                    </Space>
                  </Card>
                </Col>
              </Row>

              {/* PassWall-Style Row 2: Click-to-Probe Connectivity Cards */}
              <Row gutter={[12, 12]}>
                {SITE_ORDER.map((site) => {
                  const res = probes[site.id];
                  const isProbing = probingTarget === 'all' || probingTarget === site.id;
                  return (
                    <Col xs={24} sm={12} lg={6} key={site.id}>
                      <button
                        type="button"
                        aria-label={`探测 ${site.name}`}
                        disabled={!cfg?.configured || isProbing || busy}
                        onClick={() => void runProbe(site.id)}
                        style={{
                          width: '100%',
                          padding: 0,
                          border: 'none',
                          background: 'transparent',
                          textAlign: 'left',
                          cursor: !cfg?.configured || isProbing || busy ? 'wait' : 'pointer',
                        }}
                        title="点击单独重新探测"
                      >
                        <Card hoverable size="small" styles={{ body: { padding: '14px 16px' } }}>
                          <Space size={14} align="center" style={{ width: '100%' }}>
                            <SiteIcon id={site.id} />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <Space size={6}>
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                  {site.name}
                                </Typography.Text>
                                <Tag
                                  style={{
                                    fontSize: 10,
                                    lineHeight: '16px',
                                    padding: '0 4px',
                                    marginInlineEnd: 0,
                                  }}
                                >
                                  {site.via === 'direct' ? '直连' : '代理'}
                                </Tag>
                              </Space>
                              <div style={{ marginTop: 2 }}>
                                {isProbing ? (
                                  <Spin size="small" aria-live="off" />
                                ) : res ? (
                                  res.ok ? (
                                    <Typography.Text
                                      strong
                                      style={{
                                        fontSize: 15,
                                        color: latencyColor(res.latency_ms),
                                        fontVariantNumeric: 'tabular-nums',
                                      }}
                                    >
                                      {res.latency_ms.toFixed(2)} ms
                                    </Typography.Text>
                                  ) : (
                                    <Typography.Text
                                      strong
                                      style={{ fontSize: 14, color: '#ff4d4f' }}
                                    >
                                      连接失败
                                    </Typography.Text>
                                  )
                                ) : (
                                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                                    点击检测
                                  </Typography.Text>
                                )}
                              </div>
                            </div>
                          </Space>
                        </Card>
                      </button>
                    </Col>
                  );
                })}
              </Row>

              {/* Main Content: Left = Mode + All 21 Regions, Right = Interactive Live View */}
              <Row gutter={[16, 16]}>
                <Col xs={24} xl={11}>
                  <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    {/* Mode Switcher Card */}
                    <Card
                      size="small"
                      title={
                        <Space>
                          <SafetyCertificateOutlined aria-hidden />
                          <span>代理模式切换（极速 / 安全）</span>
                        </Space>
                      }
                      extra={
                        <Tag color={currentMode === 'full_mask' ? 'blue' : 'cyan'}>
                          当前：{currentMode === 'full_mask' ? '安全模式' : '极速模式'}
                        </Tag>
                      }
                    >
                      <Space direction="vertical" size={10} style={{ width: '100%' }}>
                        <Segmented
                          block
                          disabled={busy || !cfg?.configured}
                          value={currentMode}
                          onChange={(val) => void handleSwitchMode(val as KuaiMode)}
                          options={[
                            {
                              value: 'full_speed',
                              label: (
                                <Space size={6}>
                                  <ThunderboltOutlined aria-hidden />
                                  <span>极速模式 (Full Speed)</span>
                                </Space>
                              ),
                            },
                            {
                              value: 'full_mask',
                              label: (
                                <Space size={6}>
                                  <SafetyCertificateOutlined aria-hidden />
                                  <span>安全模式 (Full Mask · 推荐)</span>
                                </Space>
                              ),
                            },
                          ]}
                        />
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {currentMode === 'full_mask'
                            ? '安全模式（Full Mask）：全局加密转发所有流量并隐藏真实 IP，3X-UI 下游 DNS/代理最稳定。'
                            : '极速模式（Full Speed）：快连内置智能分流，仅代理需加速的目标；切换模式时会自动先断开再重连，避免报错。'}
                        </Typography.Text>
                      </Space>
                    </Card>

                    {/* All 21 Regions Card */}
                    <Card
                      title={
                        <Space>
                          <GlobalOutlined aria-hidden />
                          <span>全部国家 / 地区节点（共 {regions.length || 21} 个）</span>
                        </Space>
                      }
                      extra={
                        activeLoc ? (
                          <Tag color="blue">
                            当前：{REGION_FLAGS[activeLoc] || ''} {activeLoc}
                            {status?.egress?.colo ? ` / ${status.egress.colo}` : ''}
                          </Tag>
                        ) : null
                      }
                    >
                      <Spin spinning={loadingStatus && !status} aria-live="off">
                        <Space direction="vertical" size={12} style={{ width: '100%' }}>
                          {autoRegions.length > 0 && (
                            <div>
                              <Typography.Text
                                type="secondary"
                                style={{ display: 'block', marginBottom: 8 }}
                              >
                                智能选线
                              </Typography.Text>
                              {renderRegionButtons(autoRegions)}
                            </div>
                          )}

                          {asiaRegions.length > 0 && (
                            <div>
                              <Divider style={{ margin: '8px 0' }} />
                              <Typography.Text
                                type="secondary"
                                style={{ display: 'block', marginBottom: 8 }}
                              >
                                亚洲地区（低延迟推荐）
                              </Typography.Text>
                              {renderRegionButtons(asiaRegions)}
                            </div>
                          )}

                          {europeRegions.length > 0 && (
                            <div>
                              <Divider style={{ margin: '8px 0' }} />
                              <Typography.Text
                                type="secondary"
                                style={{ display: 'block', marginBottom: 8 }}
                              >
                                欧洲地区
                              </Typography.Text>
                              {renderRegionButtons(europeRegions)}
                            </div>
                          )}

                          {americaRegions.length > 0 && (
                            <div>
                              <Divider style={{ margin: '8px 0' }} />
                              <Typography.Text
                                type="secondary"
                                style={{ display: 'block', marginBottom: 8 }}
                              >
                                美洲地区（北美 / 南美）
                              </Typography.Text>
                              {renderRegionButtons(americaRegions)}
                            </div>
                          )}

                          {oceaniaRegions.length > 0 && (
                            <div>
                              <Divider style={{ margin: '8px 0' }} />
                              <Typography.Text
                                type="secondary"
                                style={{ display: 'block', marginBottom: 8 }}
                              >
                                大洋洲地区
                              </Typography.Text>
                              {renderRegionButtons(oceaniaRegions)}
                            </div>
                          )}

                          <Divider style={{ margin: '8px 0' }} />
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            切换任意节点时会自动先安全断开旧连接再选区重连，3X-UI
                            下游全部用户几秒内自动生效，无需更新订阅。
                          </Typography.Text>
                        </Space>
                      </Spin>
                    </Card>
                  </Space>
                </Col>

                <Col xs={24} xl={13}>
                  <Card
                    title={
                      <Space>
                        <Badge status={isConnected ? 'processing' : 'error'} />
                        <span>快连实时画面（支持直接点击与滚轮）</span>
                      </Space>
                    }
                    extra={
                      <Space size={8} wrap>
                        <Tooltip title="每 3 秒自动刷新画面">
                          <Space size={4}>
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                              自动刷新
                            </Typography.Text>
                            <Switch
                              size="small"
                              aria-label="自动刷新快连实时画面"
                              checked={autoRefresh}
                              onChange={setAutoRefresh}
                            />
                          </Space>
                        </Tooltip>
                        <Button
                          size="small"
                          icon={<ReloadOutlined aria-hidden />}
                          onClick={refreshScreen}
                        >
                          刷新画面
                        </Button>
                      </Space>
                    }
                  >
                    <Space wrap size={[6, 6]} style={{ marginBottom: 12 }}>
                      <Button
                        size="small"
                        icon={<HomeOutlined aria-hidden />}
                        disabled={busy}
                        onClick={() => void handleAction('home', '回到主页')}
                      >
                        回到主页
                      </Button>
                      <Button
                        size="small"
                        icon={<SwapOutlined aria-hidden />}
                        disabled={busy}
                        onClick={() => void handleAction('switch_region', '断开并打开地区列表')}
                      >
                        打开地区列表
                      </Button>
                      <Button
                        size="small"
                        icon={<ArrowUpOutlined aria-hidden />}
                        disabled={busy}
                        onClick={() => void handleScroll(5)}
                      >
                        向上滚动
                      </Button>
                      <Button
                        size="small"
                        icon={<ArrowDownOutlined aria-hidden />}
                        disabled={busy}
                        onClick={() => void handleScroll(-5)}
                      >
                        向下滚动
                      </Button>
                      <Button
                        size="small"
                        disabled={busy}
                        onClick={() => void handleAction('dismiss_popup', '关闭弹窗')}
                      >
                        关闭弹窗 (OK)
                      </Button>
                    </Space>

                    <div
                      style={{
                        position: 'relative',
                        borderRadius: 8,
                        overflow: 'hidden',
                        border: '1px solid rgba(128,128,128,0.25)',
                        background: '#0f1115',
                        textAlign: 'center',
                        minHeight: 300,
                      }}
                    >
                      {cfg?.configured && !imgError ? (
                        <button
                          type="button"
                          aria-label="点击操控快连客户端画面"
                          onClick={(e) => void handleImageClick(e)}
                          onWheel={handleImageWheel}
                          style={{
                            padding: 0,
                            border: 'none',
                            background: 'transparent',
                            width: '100%',
                            maxWidth: 687,
                            display: 'block',
                            margin: '0 auto',
                            cursor: busy ? 'wait' : 'pointer',
                          }}
                        >
                          <img
                            ref={imgRef}
                            src={screenshotUrl}
                            alt="LetsVPN Live View"
                            onError={() => setImgError(true)}
                            draggable={false}
                            style={{
                              width: '100%',
                              height: 'auto',
                              display: 'block',
                              userSelect: 'none',
                            }}
                          />
                        </button>
                      ) : (
                        <div style={{ padding: '80px 16px', color: '#999' }}>
                          {cfg?.configured
                            ? '暂无法获取画面，请点击「刷新画面」或检查控制器连接'
                            : '请先配置快连控制器'}
                        </div>
                      )}
                    </div>
                  </Card>
                </Col>
              </Row>
            </Space>

            <Modal
              title="快连控制器连接设置"
              open={configOpen}
              onOk={() => void handleSaveConfig()}
              onCancel={() => setConfigOpen(false)}
              confirmLoading={savingConfig}
              okText="保存"
              cancelText="取消"
            >
              <Form form={configForm} layout="vertical">
                <Form.Item
                  name="url"
                  label="控制器内网地址 (kuai-ctrl URL)"
                  rules={[{ required: true, message: '请输入控制器 URL' }]}
                  extra="仅由 3X-UI 后端内网调用，不对外网暴露。"
                >
                  <Input placeholder="http://<lan-ip>:10809" />
                </Form.Item>
                <Form.Item
                  name="token"
                  label="访问 Token (Bearer)"
                  rules={[
                    {
                      required: !cfg?.hasToken,
                      message: '请输入认证 Token',
                    },
                  ]}
                  extra={
                    cfg?.hasToken
                      ? '已保存 Token，如无需更改可留空。'
                      : '对应 kuai-ctrl 服务端配置中的 CTRL_TOKEN。'
                  }
                >
                  <Input.Password
                    placeholder={cfg?.hasToken ? '留空保持当前 Token' : '输入 CTRL_TOKEN'}
                  />
                </Form.Item>
              </Form>
            </Modal>
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
