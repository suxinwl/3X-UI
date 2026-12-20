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
  Space,
  Spin,
  Statistic,
  Switch,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  GlobalOutlined,
  HomeOutlined,
  LinkOutlined,
  PoweroffOutlined,
  ReloadOutlined,
  RocketOutlined,
  SettingOutlined,
  SwapOutlined,
  SyncOutlined,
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
  };
  egress: {
    ok: boolean;
    ip: string;
    loc: string;
    colo: string;
    latency_ms: number;
  };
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
};

const JSON_OPTS = {
  headers: { 'Content-Type': 'application/json' },
  timeout: 65000,
  silentSuccess: true,
};

function getBasePath(): string {
  const raw = (typeof window !== 'undefined' && window.X_UI_BASE_PATH) || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export default function LetsVpnPage() {
  const { antdThemeConfig } = useTheme();
  const [messageApi, contextHolder] = message.useMessage();
  const [configForm] = Form.useForm<{ url: string; token: string }>();

  const [cfg, setCfg] = useState<KuaiConfigInfo | null>(null);
  const [status, setStatus] = useState<KuaiStatus | null>(null);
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

  useEffect(() => {
    let active = true;
    void (async () => {
      const info = await loadConfig();
      if (!active) return;
      if (info?.configured) {
        await fetchStatus(false);
        refreshScreen();
      } else {
        setConfigOpen(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadConfig, fetchStatus, refreshScreen]);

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
      `正在切换至 ${REGION_FLAGS[region.code] || ''} ${region.zh}（约 10-20 秒）...`,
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
        } else {
          messageApi.warning(`已点选 ${region.zh}，请查看右侧实时画面确认连接状态或弹窗`);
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

  const handleAction = async (action: string, label: string) => {
    setActing(`action:${action}`);
    const hide = messageApi.loading(`正在执行：${label}...`, 0);
    try {
      const res = await HttpUtil.post<KuaiStatus>('/panel/api/kuai/action', { action }, JSON_OPTS);
      if (res.success && res.obj) {
        setStatus(res.obj);
        refreshScreen();
        messageApi.success(`${label}完成`);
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
        { headers: { 'Content-Type': 'application/json' }, timeout: 15000, silent: true },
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

  const activeLoc = (status?.egress?.loc || '').toUpperCase();
  const isConnected = status?.egress?.ok || status?.gui?.vpn_ui === 'connected';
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
            style={{ minWidth: 108 }}
          >
            <span>
              {REGION_FLAGS[reg.code] || '🌐'} {reg.zh}
            </span>
          </Button>
        );
      })}
    </Space>
  );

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
                          统一查看出口状态、一键切换国家/地区，并支持直接点击实时画面操控客户端
                        </Typography.Text>
                      </div>
                    </Space>
                  </Col>
                  <Col>
                    <Space wrap>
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

              {/* Status Summary Row */}
              <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} lg={6}>
                  <Card size="small">
                    <Statistic
                      title="VPN 连接状态"
                      value={
                        isConnected
                          ? '已连接'
                          : status?.gui?.vpn_ui === 'disconnected'
                            ? '已断开'
                            : '检测中'
                      }
                      prefix={
                        isConnected ? (
                          <CheckCircleOutlined aria-hidden style={{ color: '#52c41a' }} />
                        ) : (
                          <CloseCircleOutlined aria-hidden style={{ color: '#ff4d4f' }} />
                        )
                      }
                      valueStyle={{ color: isConnected ? '#52c41a' : '#ff4d4f', fontSize: 20 }}
                    />
                  </Card>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Card size="small">
                    <Statistic
                      title="当前出口国家 / 机房"
                      value={
                        status?.egress?.ok
                          ? `${REGION_FLAGS[activeLoc] || '🌐'} ${activeLoc || '-'} ${status.egress.colo ? `/ ${status.egress.colo}` : ''}`
                          : '无出口'
                      }
                      valueStyle={{ fontSize: 20 }}
                    />
                  </Card>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Card size="small">
                    <Statistic
                      title="当前公网出口 IP"
                      value={status?.egress?.ip || '-'}
                      valueStyle={{ fontSize: 18, fontFamily: 'monospace' }}
                    />
                  </Card>
                </Col>
                <Col xs={24} sm={12} lg={6}>
                  <Card size="small">
                    <Statistic
                      title="探测延迟 / 容器健康"
                      value={status?.egress?.ok ? `${status.egress.latency_ms} ms` : '-'}
                      suffix={
                        <Tag
                          color={status?.container?.health === 'healthy' ? 'success' : 'warning'}
                          style={{ marginLeft: 8 }}
                        >
                          {status?.container?.health || 'unknown'}
                        </Tag>
                      }
                      valueStyle={{ fontSize: 20 }}
                    />
                  </Card>
                </Col>
              </Row>

              {/* Main Content: Left = Region Switcher, Right = Interactive Screen */}
              <Row gutter={[16, 16]}>
                <Col xs={24} xl={11}>
                  <Card
                    title={
                      <Space>
                        <GlobalOutlined aria-hidden />
                        <span>一键切换国家 / 地区</span>
                      </Space>
                    }
                    extra={
                      activeLoc ? (
                        <Tag color="blue">
                          当前：{REGION_FLAGS[activeLoc] || ''} {activeLoc}
                        </Tag>
                      ) : null
                    }
                  >
                    <Spin spinning={loadingStatus && !status} aria-live="off">
                      <Space direction="vertical" size={14} style={{ width: '100%' }}>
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
                              亚洲常用地区（低延迟推荐）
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

                        <Divider style={{ margin: '8px 0' }} />
                        <Alert
                          type="info"
                          showIcon
                          message="切换美洲 / 大洋洲或其他地区"
                          description="如需切换美国、加拿大、澳大利亚等位于列表下方的地区：先点右侧「打开地区列表」→「向下滚动」→ 直接用鼠标点击画面中的目标国家 → 点「连接」即可。切换后所有 3X-UI 用户几秒内自动生效，无需更新订阅。"
                        />
                      </Space>
                    </Spin>
                  </Card>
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
