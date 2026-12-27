"""Require explicit checkout approval before placing an order."""
from alembic import op
import sqlalchemy as sa
revision="0002"
down_revision="0001"
branch_labels=None
depends_on=None
def upgrade():
    op.add_column("previews",sa.Column("approved",sa.Boolean(),nullable=False,server_default=sa.false()))
def downgrade():
    op.drop_column("previews","approved")
