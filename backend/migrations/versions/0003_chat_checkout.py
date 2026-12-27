"""Track the preview explicitly presented in Genie chat."""
from alembic import op
import sqlalchemy as sa

revision="0003"
down_revision="0002"
branch_labels=None
depends_on=None

def upgrade():
    op.create_table("chat_checkouts",
        sa.Column("user_id",sa.String(36),sa.ForeignKey("users.id"),primary_key=True),
        sa.Column("preview_id",sa.String(36),sa.ForeignKey("previews.id"),nullable=False),
        sa.Column("extra_asked",sa.Boolean(),nullable=False,server_default=sa.false()))

def downgrade():
    op.drop_table("chat_checkouts")
