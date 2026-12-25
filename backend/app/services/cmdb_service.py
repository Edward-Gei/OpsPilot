"""CMDB 业务服务：主机/应用 CRUD、自动补全、删除保护、多对多关联。

删除保护规则（03-数据库设计 §3.3）：
    删主机：被应用关联 → 42201；V2 范式下工单引用的是作业主机（job_host），
    与 CMDB 主机已解耦，无工单侧删除保护
    删应用：V2 模型中工单不再引用应用，无工单侧删除保护
"""
from sqlalchemy import String, and_, case, cast, delete, func, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.response import Errors
from app.models.cmdb import AppHost, Application, Host
from app.models.application_config import ConfigFile, ConfigFileApplication, ConfigPlatformInstance
from app.models.job import ProcessTemplate, TicketTemplate, TicketTemplateApplication
from app.models.database_management import DatabaseInstance, DatabaseInstanceApplication, DatabaseInstanceHost
from app.services.database_quota_service import bucket as database_bucket


# ---------- 主机 ----------

async def get_host_or_404(session: AsyncSession, host_id: int) -> Host:
    """按 ID 取主机，不存在抛 40401。"""
    host = await session.get(Host, host_id)
    if host is None:
        raise Errors.not_found("主机不存在")
    return host


async def list_hosts(
    session: AsyncSession,
    *,
    page: int,
    page_size: int,
    keyword: str | None = None,
    host_id: int | None = None,
    platform: str | None = None,
    region: str | None = None,
    environment: str | None = None,
    status: str | None = None,
    name_only: bool = False,
    sort_by: str | None = None,
    sort_order: str | None = None,
) -> tuple[list[Host], int]:
    """分页查主机；默认搜索可见业务列，name_only 保留原主机名/IP 范围。"""
    query = _host_filter_query(
        keyword=keyword, host_id=host_id, platform=platform, region=region, environment=environment,
        status=status, name_only=name_only,
    )
    total = (await session.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    order_by = _host_order_by(sort_by, sort_order)
    rows = await session.execute(query.order_by(*order_by).offset((page - 1) * page_size).limit(page_size))
    return list(rows.scalars()), total


def _host_filter_query(
    *,
    keyword: str | None = None,
    host_id: int | None = None,
    platform: str | None = None,
    region: str | None = None,
    environment: str | None = None,
    status: str | None = None,
    name_only: bool = False,
):
    """主机筛选查询构造：列表与导出共用同一套过滤语义。"""
    query = select(Host)
    if host_id is not None:
        query = query.where(Host.id == host_id)
    if keyword:
        like = f"%{keyword}%"
        if name_only:
            query = query.where(Host.hostname.like(like) | Host.ip.like(like))
        else:
            columns = (
                Host.hostname, Host.ip, Host.public_ip, Host.project, Host.ri, Host.host_series,
                Host.platform, Host.region, Host.os, Host.environment,
            )
            numeric = (Host.cpu_cores, Host.memory_gb, Host.disk_gb, Host.ssh_port)
            # 与 HostList.specText 的单位、缺失值占位和全空显示保持一致。
            cpu = case((Host.cpu_cores.is_(None), literal("?")),
                       else_=cast(Host.cpu_cores, String) + literal("C"))
            memory = case((Host.memory_gb.is_(None), literal("?")),
                          else_=cast(Host.memory_gb, String) + literal("G"))
            disk = case((Host.disk_gb.is_(None), literal("?")),
                        else_=cast(Host.disk_gb, String) + literal("G"))
            spec = case(
                (and_(Host.cpu_cores.is_(None), Host.memory_gb.is_(None), Host.disk_gb.is_(None)), literal("—")),
                else_=cpu + literal(" / ") + memory + literal(" / ") + disk,
            )
            labels = {"online": "在线", "offline": "离线", "maintenance": "维护"}
            states = [Host.status == value for value, label in labels.items() if keyword in label]
            query = query.where(or_(
                *(column.like(like) for column in columns),
                *(cast(column, String).like(like) for column in numeric),
                spec.like(like),
                *states,
            ))
    if platform:
        query = query.where(Host.platform == platform)
    if region:
        query = query.where(Host.region == region)
    if environment:
        query = query.where(Host.environment == environment)
    if status:
        query = query.where(Host.status == status)
    return query


def _host_order_by(sort_by: str | None, sort_order: str | None):
    """主机可见列排序；合并资源列按数值三元组比较，空值始终置后。"""
    columns = {
        "hostname": Host.hostname, "ip": Host.ip, "public_ip": Host.public_ip,
        "project": Host.project, "ri": Host.ri, "host_series": Host.host_series,
        "platform": Host.platform, "region": Host.region, "os": Host.os,
        "environment": Host.environment, "status": Host.status, "ssh_port": Host.ssh_port,
        "created_at": Host.created_at,
    }
    if sort_by == "spec":
        fields = (Host.cpu_cores, Host.memory_gb, Host.disk_gb)
        return tuple(part for field in fields for part in (
            field.is_(None), field.asc() if sort_order == "asc" else field.desc()
        )) + (Host.id.desc(),)
    if sort_by in columns:
        field = columns[sort_by]
        return (field.is_(None), field.asc() if sort_order == "asc" else field.desc(), Host.id.desc())
    return (Host.id.desc(),)


async def iter_hosts_filtered(
    session: AsyncSession, *, sort_by: str | None = None, sort_order: str | None = None, **filters
) -> list[Host]:
    """按筛选条件取全量主机；默认按 ID 升序，指定排序时与列表一致。"""
    order_by = _host_order_by(sort_by, sort_order) if sort_by else (Host.id.asc(),)
    rows = await session.execute(_host_filter_query(**filters).order_by(*order_by))
    return list(rows.scalars())


async def create_host(session: AsyncSession, *, created_by: int, **fields) -> Host:
    """新增主机；IP 全局唯一，冲突抛 40901。"""
    await _ensure_ip_unique(session, fields["ip"])
    host = Host(created_by=created_by, **fields)
    session.add(host)
    await session.flush()
    return host


async def update_host(session: AsyncSession, host_id: int, **fields) -> Host:
    """编辑主机；变更 IP 时重新校验唯一性。"""
    host = await get_host_or_404(session, host_id)
    if fields.get("ip") and fields["ip"] != host.ip:
        await _ensure_ip_unique(session, fields["ip"])
    for key, value in fields.items():
        setattr(host, key, value)
    await session.flush()
    return host


async def _ensure_ip_unique(session: AsyncSession, ip: str) -> None:
    """IP 唯一性校验：已存在抛 40901（HOST-02）。"""
    exists = (await session.execute(select(Host.id).where(Host.ip == ip))).scalar_one_or_none()
    if exists is not None:
        raise Errors.conflict(f"IP {ip} 已存在（主机 #{exists}）")


async def delete_host(session: AsyncSession, host_id: int) -> Host:
    """删除主机；删除保护：被应用关联时拒绝（HOST-10）。

    V2 范式下工单的 job_host_id 引用 job_host 表，与 CMDB host 属不同 ID 空间
    且两者无外键关联，故不再做工单侧删除保护。"""
    await database_bucket(session, "global", "all")
    host = await get_host_or_404(session, host_id)
    app_names = (
        await session.execute(
            select(Application.name)
            .join(AppHost, AppHost.app_id == Application.id)
            .where(AppHost.host_id == host_id)
        )
    ).scalars().all()
    if app_names:
        raise Errors.rejected(f"主机被应用引用，无法删除：{'、'.join(app_names[:5])}")
    await session.execute(delete(DatabaseInstanceHost).where(DatabaseInstanceHost.host_id == host_id))
    await session.delete(host)
    await session.flush()
    return host


async def suggest_host_field(session: AsyncSession, field: str, q: str | None) -> list[str]:
    """平台/区域/主机系列自由文本自动补全：返回已有去重值。"""
    column = {
        "platform": Host.platform,
        "region": Host.region,
        "host_series": Host.host_series,
    }.get(field)
    if column is None:
        raise Errors.param("field 仅支持 platform / region / host_series")
    query = select(column).where(column.is_not(None)).distinct().order_by(column).limit(20)
    if q:
        query = query.where(column.like(f"%{q}%"))
    return [v for v in (await session.execute(query)).scalars() if v]


async def get_host_apps(session: AsyncSession, host_id: int) -> list[Application]:
    """主机详情反查关联应用（APP-05）。"""
    rows = await session.execute(
        select(Application)
        .join(AppHost, AppHost.app_id == Application.id)
        .where(AppHost.host_id == host_id)
        .order_by(Application.id)
    )
    return list(rows.scalars())


# ---------- 应用 ----------

async def list_app_systems(session: AsyncSession) -> list[str]:
    """返回已有的非空所属系统名称，供列表精确筛选。"""
    rows = await session.execute(
        select(Application.system_name).where(Application.system_name.is_not(None))
        .distinct().order_by(Application.system_name)
    )
    return [name for name in rows.scalars() if name and name.strip()]


async def get_app_or_404(session: AsyncSession, app_id: int) -> Application:
    """按 ID 取应用，不存在抛 40401。"""
    app = await session.get(Application, app_id)
    if app is None:
        raise Errors.not_found("应用不存在")
    return app


async def list_apps(
    session: AsyncSession,
    *,
    page: int,
    page_size: int,
    keyword: str | None = None,
    app_id: int | None = None,
    language: str | None = None,
    deploy_type: str | None = None,
    project_type: str | None = None,
    business_line: str | None = None,
    system_name: str | None = None,
    service_level: str | None = None,
    name_only: bool = False,
    sort_by: str | None = None,
    sort_order: str | None = None,
) -> tuple[list[Application], int, dict[int, dict]]:
    """分页查应用；返回 (列表, 总数, {app_id: 关联主机数+IP 清单})。"""
    query = _app_filter_query(
        keyword=keyword, app_id=app_id, language=language, deploy_type=deploy_type, project_type=project_type,
        business_line=business_line, system_name=system_name, service_level=service_level,
        name_only=name_only,
    )
    total = (await session.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    # 关联主机数须在数据库侧排序，分页后聚合会使跨页顺序错误。
    sort_columns = {
        "name": Application.name,
        "language": Application.language,
        "deploy_type": Application.deploy_type,
        "project_type": Application.project_type,
        "host_count": select(func.count(AppHost.id)).where(AppHost.app_id == Application.id)
            .correlate(Application).scalar_subquery(),
        "business_line": Application.business_line,
        "system_name": Application.system_name,
        "service_level": Application.service_level,
        "ops_owner": Application.ops_owner,
        "dev_owner": Application.dev_owner,
        "config_mount_type": Application.config_mount_type,
        "service_port": Application.service_port,
        "cpu_quota": Application.cpu_quota,
        "mem_quota": Application.mem_quota,
        "description": Application.description,
        "created_at": Application.created_at,
    }
    order_by = (Application.id.desc(),)
    if sort_by in sort_columns:
        column = sort_columns[sort_by]
        order_by = (column.asc() if sort_order == "asc" else column.desc(), Application.id.desc())
    rows = await session.execute(
        query.order_by(*order_by).offset((page - 1) * page_size).limit(page_size)
    )
    apps = list(rows.scalars())
    # 关联主机明细一次查出，Python 侧聚合主机数和 IP 清单（列表展示用）
    return apps, total, await _app_host_stats(session, apps)


def _app_filter_query(
    *,
    keyword: str | None = None,
    app_id: int | None = None,
    language: str | None = None,
    deploy_type: str | None = None,
    project_type: str | None = None,
    business_line: str | None = None,
    system_name: str | None = None,
    service_level: str | None = None,
    name_only: bool = False,
):
    """应用列表与导出共用筛选；默认搜索可见业务列，name_only 保留旧范围。"""
    query = select(Application)
    if app_id is not None:
        query = query.where(Application.id == app_id)
    if keyword:
        like = f"%{keyword}%"
        original_columns = (
            Application.name, Application.system_name, Application.ops_owner,
            Application.dev_owner, Application.service_port,
        )
        columns = original_columns if name_only else (
            Application.name, Application.language,
            Application.business_line, Application.system_name, Application.service_level,
            Application.ops_owner, Application.dev_owner, Application.service_port,
            Application.cpu_quota, Application.mem_quota, Application.config_mount_type,
            Application.description,
        )
        matches = [column.like(like) for column in columns]
        if not name_only:
            host_count = select(func.count(AppHost.id)).where(AppHost.app_id == Application.id).correlate(Application).scalar_subquery()
            labels = {"shell": "Shell", "docker": "Docker", "k8s": "K8s",
                      "frontend": "前端", "backend": "后端"}
            matches.append((cast(host_count, String) + literal(" 台")).like(like))
            matches.extend(
                Application.deploy_type == value if value in ("shell", "docker", "k8s")
                else Application.project_type == value
                for value, label in labels.items() if keyword.lower() in label.lower()
            )
            config_mount_labels = {
                "nacos": "nacos",
                "server_local": "服务器本地配置",
                "gitlab": "gitlab仓库",
            }
            matches.extend(
                Application.config_mount_type == value
                for value, label in config_mount_labels.items()
                if keyword.lower() in label.lower()
            )
        query = query.where(or_(*matches))
    if language:
        query = query.where(Application.language == language)
    if deploy_type:
        query = query.where(Application.deploy_type == deploy_type)
    if project_type:
        query = query.where(Application.project_type == project_type)
    if business_line:
        query = query.where(Application.business_line == business_line)
    if system_name:
        query = query.where(Application.system_name == system_name)
    if service_level:
        query = query.where(Application.service_level == service_level)
    return query


async def iter_apps_filtered(session: AsyncSession, **filters) -> tuple[list[Application], dict[int, dict]]:
    """按筛选条件取全量应用，供导出使用。"""
    rows = await session.execute(_app_filter_query(**filters).order_by(Application.id.asc()))
    apps = list(rows.scalars())
    return apps, await _app_host_stats(session, apps)


async def _app_host_stats(session: AsyncSession, apps: list[Application]) -> dict[int, dict]:
    """一次查询聚合应用关联主机数量与 IP 清单。"""
    host_stats: dict[int, dict] = {}
    if apps:
        detail_rows = await session.execute(
            select(AppHost.app_id, Host.ip)
            .join(Host, Host.id == AppHost.host_id)
            .where(AppHost.app_id.in_([a.id for a in apps]))
            .order_by(AppHost.app_id, Host.id)
        )
        for app_id, ip in detail_rows:
            stats = host_stats.setdefault(app_id, {"host_count": 0, "host_ips": []})
            stats["host_count"] += 1
            stats["host_ips"].append(ip)
    return host_stats


async def get_app_config_files(session: AsyncSession, app_id: int) -> list[dict]:
    """CMDB 详情只返回关联配置的定位和状态元信息，不读取加密正文。"""
    rows = await session.execute(
        select(ConfigFile, ConfigPlatformInstance.name, ConfigPlatformInstance.provider)
        .join(ConfigFileApplication, ConfigFileApplication.config_file_id == ConfigFile.id)
        .join(ConfigPlatformInstance, ConfigPlatformInstance.id == ConfigFile.platform_instance_id)
        .where(ConfigFileApplication.application_id == app_id)
        .order_by(ConfigFile.id.asc())
    )
    return [
        {
            "id": config_file.id,
            "name": config_file.name,
            "platform_instance_name": instance_name,
            "provider": provider,
            "locator": config_file.locator,
            "status": config_file.status,
            "drift_status": config_file.drift_status,
        }
        for config_file, instance_name, provider in rows
    ]


async def _ensure_app_name_unique(session: AsyncSession, name: str, exclude_id: int | None = None) -> None:
    """应用名唯一性校验（APP-02），冲突抛 40901。"""
    query = select(Application.id).where(Application.name == name)
    if exclude_id is not None:
        query = query.where(Application.id != exclude_id)
    if (await session.execute(query)).scalar_one_or_none() is not None:
        raise Errors.conflict(f"应用名 {name} 已存在")


async def _validate_host_ids(session: AsyncSession, host_ids: list[int]) -> None:
    """关联主机校验：存在性 + 仅限生产环境，不满足抛 40001。"""
    if not host_ids:
        return
    rows = (
        await session.execute(
            select(Host.id, Host.environment).where(Host.id.in_(host_ids))
        )
    ).all()
    found = {hid for hid, _ in rows}
    missing = set(host_ids) - found
    if missing:
        raise Errors.param(f"主机不存在: {sorted(missing)}")
    non_prod = sorted(hid for hid, env in rows if env != "prod")
    if non_prod:
        raise Errors.param(f"应用仅可关联生产环境主机，非生产主机: {non_prod}")


async def _replace_app_hosts(session: AsyncSession, app_id: int, host_ids: list[int]) -> None:
    """全量替换应用-主机关联（编辑页穿梭框语义）。"""
    existing = (
        await session.execute(select(AppHost).where(AppHost.app_id == app_id))
    ).scalars().all()
    target = set(host_ids)
    for link in existing:
        if link.host_id not in target:
            await session.delete(link)
    current = {link.host_id for link in existing}
    for hid in target - current:
        session.add(AppHost(app_id=app_id, host_id=hid))
    await session.flush()


async def create_app(
    session: AsyncSession, *, created_by: int, host_ids: list[int],
    config_file_ids: list[int] | None = None, ticket_template_ids: list[int] | None = None,
    database_instance_ids: list[int] | None = None, **fields
) -> Application:
    """新增应用后复用编辑校验与关联写入，同一请求事务提交。"""
    await _ensure_app_name_unique(session, fields["name"])
    app = Application(created_by=created_by, **fields)
    session.add(app)
    await session.flush()
    await update_app(session, app.id, host_ids=host_ids,
        config_file_ids=config_file_ids, ticket_template_ids=ticket_template_ids,
        database_instance_ids=database_instance_ids)
    return app


async def update_app(
    session: AsyncSession, app_id: int, *, host_ids: list[int],
    config_file_ids: list[int] | None = None, ticket_template_ids: list[int] | None = None,
    database_instance_ids: list[int] | None = None, **fields
) -> Application:
    """校验全部目标后，按请求字段替换应用的跨模块关联。"""
    app = await get_app_or_404(session, app_id)
    if fields.get("name") and fields["name"] != app.name:
        await _ensure_app_name_unique(session, fields["name"], exclude_id=app_id)
    await _validate_host_ids(session, host_ids)
    for ids, model, label in ((config_file_ids, ConfigFile, "配置文件"),
                              (ticket_template_ids, TicketTemplate, "工单模板")):
        if ids is not None:
            found = set((await session.execute(select(model.id).where(model.id.in_(ids)))).scalars())
            if set(ids) - found:
                raise Errors.param(f"{label}不存在: {sorted(set(ids) - found)}")
    if database_instance_ids is not None:
        from app.services.database_instance_service import replace_application_instances
        await replace_application_instances(session, app_id, database_instance_ids)
    for key, value in fields.items():
        setattr(app, key, value)
    await _replace_app_hosts(session, app_id, host_ids)
    if config_file_ids is not None:
        existing = (await session.execute(select(ConfigFileApplication).where(
            ConfigFileApplication.application_id == app_id))).scalars().all()
        target = set(config_file_ids)
        for link in existing:
            if link.config_file_id not in target:
                await session.delete(link)
        current = {link.config_file_id for link in existing}
        session.add_all([ConfigFileApplication(config_file_id=file_id, application_id=app_id)
                         for file_id in target - current])
    if ticket_template_ids is not None:
        existing = (await session.execute(select(TicketTemplateApplication).where(
            TicketTemplateApplication.app_id == app_id))).scalars().all()
        target = set(ticket_template_ids)
        for link in existing:
            if link.template_id not in target:
                await session.delete(link)
        current = {link.template_id for link in existing}
        session.add_all([TicketTemplateApplication(template_id=template_id, app_id=app_id)
                         for template_id in target - current])
    await session.flush()
    return app


async def get_app_ticket_templates(session: AsyncSession, app_id: int) -> list[dict]:
    """应用详情仅展示关联模板元信息，不暴露脚本、参数及密钥引用。"""
    rows = await session.execute(
        select(TicketTemplate.id, TicketTemplate.name, TicketTemplate.status,
               TicketTemplate.process_template_id, ProcessTemplate.name.label("process_template_name"))
        .join(TicketTemplateApplication, TicketTemplateApplication.template_id == TicketTemplate.id)
        .outerjoin(ProcessTemplate, ProcessTemplate.id == TicketTemplate.process_template_id)
        .where(TicketTemplateApplication.app_id == app_id).order_by(TicketTemplate.id)
    )
    return [{"id": row.id, "name": row.name, "status": row.status,
             "process_template_id": row.process_template_id,
             "process_template_name": row.process_template_name} for row in rows]


async def delete_app(session: AsyncSession, app_id: int) -> Application:
    """删除应用；关联关系级联清理。V2 模型工单不引用应用，无需工单侧删除保护。"""
    await database_bucket(session, "global", "all")
    app = await get_app_or_404(session, app_id)
    await session.execute(delete(DatabaseInstanceApplication).where(DatabaseInstanceApplication.app_id == app_id))
    await session.execute(delete(TicketTemplateApplication).where(TicketTemplateApplication.app_id == app_id))
    for link in (
        await session.execute(select(AppHost).where(AppHost.app_id == app_id))
    ).scalars():
        await session.delete(link)
    for link in (
        await session.execute(select(ConfigFileApplication).where(ConfigFileApplication.application_id == app_id))
    ).scalars():
        await session.delete(link)
    await session.delete(app)
    await session.flush()
    return app


async def get_related_database_instances(session: AsyncSession, *, app_id: int | None = None,
                                         host_id: int | None = None) -> list[dict]:
    """CMDB 仅展示业务关系定位信息，不泄露地址或凭据，也不授予查询权限。"""
    query = select(DatabaseInstance)
    if app_id is not None:
        query = query.join(DatabaseInstanceApplication, DatabaseInstanceApplication.instance_id == DatabaseInstance.id).where(DatabaseInstanceApplication.app_id == app_id)
    elif host_id is not None:
        query = query.join(DatabaseInstanceHost, DatabaseInstanceHost.instance_id == DatabaseInstance.id).where(DatabaseInstanceHost.host_id == host_id)
    else:
        return []
    return [{"id": row.id, "name": row.name, "engine": row.engine, "enabled": row.enabled}
            for row in (await session.execute(query.order_by(DatabaseInstance.id))).scalars()]


async def get_app_hosts(session: AsyncSession, app_id: int) -> list[Host]:
    """应用详情：关联主机列表。"""
    rows = await session.execute(
        select(Host)
        .join(AppHost, AppHost.host_id == Host.id)
        .where(AppHost.app_id == app_id)
        .order_by(Host.id)
    )
    return list(rows.scalars())
