from fastapi import APIRouter
from pydantic import Field

from app.api.predict import StormTime
from app.services.archive import archive
from app.services.explain_service import explain
from app.services.similarity_service import similarity_service

router = APIRouter(tags=["Explainability & Similarity"])


class ExplainRequest(StormTime):
    base_channel: int = Field(0, ge=0, le=3, description="Image under the overlay: 0 IR1, 1 WV, 2 VIS, 3 PMW")


class SimilarityRequest(StormTime):
    limit: int = Field(4, ge=1, le=20)


@router.post("/explain")
def get_explainability(req: ExplainRequest):
    """Shapley effect of each sensor and an occlusion map, both in knots."""
    return explain(req.cyclone_id, archive.row_at(req.cyclone_id, req.at), req.base_channel)


@router.post("/similar")
def get_similar_cyclones(req: SimilarityRequest):
    """Nearest past storm states in the network's embedding space, with their 24 h outcomes."""
    return similarity_service.find(req.cyclone_id, archive.row_at(req.cyclone_id, req.at), req.limit)
