"""为 CMDB 应用增加配置挂载方式字段。"""

from alembic import op
import sqlalchemy as sa


revision = "0028"
down_revision = "0027"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "application",
        sa.Column(
            "config_mount_type",
            sa.String(length=16),
            nullable=True,
            comment="配置挂载方式：nacos/server_local/gitlab",
        ),
    )


def downgrade():
    op.drop_column("application", "config_mount_type")
