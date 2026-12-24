"""CMDB 请求模型（04-API设计 §4）：主机 / 应用。"""
import ipaddress
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator


class HostUpsertRequest(BaseModel):
    """主机新增/编辑共用请求体。"""

    hostname: str = Field(min_length=1, max_length=128)
    ip: str = Field(max_length=45)
    project: Literal["mitrade", "tradingkey"] = "mitrade"
    public_ip: str | None = Field(default=None, max_length=45)
    ri: str | None = Field(default=None, max_length=64)
    host_series: str | None = Field(default=None, max_length=64)
    platform: str | None = Field(default=None, max_length=64)
    region: str | None = Field(default=None, max_length=64)
    os: str | None = Field(default=None, max_length=64)
    cpu_cores: int | None = Field(default=None, ge=1, le=4096)
    memory_gb: int | None = Field(default=None, ge=1, le=65536)
    disk_gb: int | None = Field(default=None, ge=1, le=1048576)
    environment: Literal["demo", "stage", "prod"]
    status: Literal["online", "offline", "maintenance"] = "online"
    ssh_port: int = Field(default=22, ge=1, le=65535)
    description: str | None = Field(default=None, max_length=255)

    @field_validator("ip", "public_ip")
    @classmethod
    def validate_ip(cls, v: str | None) -> str | None:
        """内外网 IP 格式校验：兼容 IPv4/IPv6。"""
        if v is None:
            return v
        try:
            ipaddress.ip_address(v)
        except ValueError as exc:
            raise ValueError(f"IP 格式不合法: {v}") from exc
        return v


class AppUpsertRequest(BaseModel):
    """应用新增/编辑共用请求体；可选关联字段按需绑定。"""

    name: str = Field(min_length=1, max_length=128)
    description: str | None = Field(default=None, max_length=255)
    language: str | None = Field(default=None, max_length=32)
    deploy_type: Literal["shell", "docker", "k8s"]
    project_type: Literal["frontend", "backend"] = "frontend"
    business_line: Literal["mitrade", "tradingkey"] = "mitrade"
    system_name: str | None = Field(default=None, max_length=128)
    service_level: Literal["核心服务", "一般服务"] = "核心服务"
    ops_owner: str | None = Field(default=None, max_length=64)
    dev_owner: str | None = Field(default=None, max_length=64)
    repo_url: str | None = Field(default=None, max_length=255)
    config_mount_type: Literal["nacos", "server_local", "gitlab"] | None = None
    service_port: str | None = Field(default=None, max_length=64)
    cpu_quota: str | None = Field(default=None, max_length=64)
    mem_quota: str | None = Field(default=None, max_length=64)
    host_ids: list[int] = Field(default_factory=list)
    config_file_ids: list[Annotated[int, Field(strict=True, gt=0)]] | None = None
    ticket_template_ids: list[Annotated[int, Field(strict=True, gt=0)]] | None = None
    database_instance_ids: list[Annotated[int, Field(strict=True, gt=0)]] | None = None

    @field_validator("config_file_ids", "ticket_template_ids", "database_instance_ids")
    @classmethod
    def validate_association_ids(cls, value: list[int] | None) -> list[int]:
        if value is None or len(value) != len(set(value)):
            raise ValueError("关联 ID 不能为空或重复")
        return value


class AppUpdateRequest(AppUpsertRequest):
    """保留编辑请求类型，兼容原有路由与测试导入。"""
